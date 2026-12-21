---
id: ACC
status: approved
issue: 105
contracts:
  [
    RegisterRequest,
    User,
    LogInRequest,
    Session,
    ChangePasswordRequest,
    AboutMe,
    UpdateAboutMeRequest,
    UpdateNameRequest,
  ]
---

# Accounts

Where it lives: `apps/api/src/accounts.ts`

## Purpose

Everything about users and tokens that is not HTTP and not SQL:
registering, logging in, checking a token and changing a password or a name. The
api's routes call it; it stores users through the `AccountStore` seam,
hashes passwords with `password.ts` and signs tokens as JWTs. Input is
already parsed with the contracts; this module does not validate shapes
again.

## Interface

Everything a caller must know to use this module. Tests use only this.

### Exports

| Export           | Kind     | Summary                                                                                                           |
| ---------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| `createAccounts` | function | `createAccounts({ store, now, jwtSecret, passwords })`: an `Accounts`                                             |
| `Accounts`       | type     | `register`, `logIn`, `authenticate`, `changePassword`, `logOut`, `aboutMe`, `updateAboutMe`, `updateName` (below) |
| `AccountStore`   | type     | What accounts needs from storage (the seam)                                                                       |
| `StoredUser`     | type     | `{ id, name, email, passwordHash, tokenVersion }`                                                                 |
| `Result`         | type     | `{ ok: true, value } \| { ok: false, code }`                                                                      |

`Accounts` (all async):

| Method                                         | Returns                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `register(RegisterRequest)`                    | `Result<User, "email_taken">`                                    |
| `logIn(LogInRequest)`                          | `Result<Session, "invalid_credentials" \| "email_not_verified">` |
| `authenticate(token)`                          | `User \| undefined`                                              |
| `changePassword(token, ChangePasswordRequest)` | `Result<Session, "unauthenticated" \| "invalid_credentials">`    |
| `logOut(token)`                                | `Result<null, "unauthenticated">`                                |
| `aboutMe(token)`                               | `Result<AboutMe, "unauthenticated">`                             |
| `updateAboutMe(token, UpdateAboutMeRequest)`   | `Result<AboutMe, "unauthenticated">`                             |
| `updateName(token, UpdateNameRequest)`         | `Result<User, "unauthenticated">`                                |

`now: () => Date` is the clock, `store: AccountStore` the storage, and
`jwtSecret: string` the HS256 signing key.

`AccountStore` (all async):

| Method                                                                          | Does                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `insertUser({ name, email, passwordHash, aboutMe? })`                           | Adds a user with a new UUID, `tokenVersion: 0` and `emailVerified: false`; returns `StoredUser`, or `"email_taken"`                                                                                                                                                                 |
| `findUserByEmail(email)`                                                        | `StoredUser \| undefined`; exact match                                                                                                                                                                                                                                              |
| `findUserById(id)`                                                              | `StoredUser \| undefined`                                                                                                                                                                                                                                                           |
| `setPasswordHash(userId, passwordHash)`                                         | Replaces the hash and adds 1 to `tokenVersion`; returns the updated `StoredUser`                                                                                                                                                                                                    |
| `endSessions(userId)`                                                           | Adds 1 to `tokenVersion` and keeps the hash; returns the updated `StoredUser`                                                                                                                                                                                                       |
| `markEmailVerified(userId)`                                                     | Sets `emailVerified: true`                                                                                                                                                                                                                                                          |
| `insertVerification({ userId, tokenHash, expiresAt })`                          | Stores one verification link (`verification.md`)                                                                                                                                                                                                                                    |
| `takeVerification(tokenHash)`                                                   | Deletes and returns `{ userId, expiresAt }`, or `undefined`                                                                                                                                                                                                                         |
| `insertVerificationWithin({ userId, tokenHash, expiresAt, max, expiresAfter })` | If the user has fewer than `max` stored links whose `expiresAt` is later than `expiresAfter`, does `insertVerification` and returns `true`; otherwise stores nothing and returns `false`. Counting and storing are one step: calls at the same time cannot both take the last place |
| `findAboutMe(userId)`                                                           | The user's About Me, `""` if none was given; `undefined` for an unknown user                                                                                                                                                                                                        |
| `setAboutMe(userId, aboutMe)`                                                   | Replaces the About Me; changes nothing else, `tokenVersion` included                                                                                                                                                                                                                |
| `setName(userId, name)`                                                         | Replaces the name; changes nothing else, `tokenVersion` included                                                                                                                                                                                                                    |
| `insertLoginFailure(email, at)`                                                 | Stores one failed login for `email` (already lowercased) at `at`                                                                                                                                                                                                                    |
| `countLoginFailures(email, since)`                                              | The number of failures stored for `email` whose time is later than `since`                                                                                                                                                                                                          |
| `clearLoginFailures(email)`                                                     | Deletes every failure stored for `email`; other emails keep theirs                                                                                                                                                                                                                  |
| `insertPasswordReset({ userId, tokenHash, expiresAt })`                         | Stores one reset link (`password-reset.md`)                                                                                                                                                                                                                                         |
| `takePasswordReset(tokenHash)`                                                  | If the link is stored, deletes it and every other reset link of the same user, and returns `{ userId, expiresAt }`; otherwise `undefined`                                                                                                                                           |

Rules a caller can rely on:

- Emails are lowercased before they are stored or looked up, so they
  compare without case.
- A token is a JWT signed with HS256 and `jwtSecret`. Its claims are `sub`
  (the user id), `ver` (the user's `tokenVersion`), `iat`, `exp` (24 hours
  after `now()` at log in) and `jti` (random, so no two tokens are the
  same). Callers must not depend on the claims; they may change.
- `authenticate` accepts a token only if the signature is right, `now()`
  is before `exp`, the user still exists and `ver` equals the user's
  `tokenVersion`. Expiry is checked against `now()`, not the real clock.
- A password change bumps `tokenVersion`, so every token issued before it
  stops working, including the one that made the change. The change
  returns a new `Session` instead.
- Logging in needs a verified email: with the right password and
  `emailVerified: false`, `logIn` gives `email_not_verified`. With a wrong
  password it gives `invalid_credentials`, verified or not.
- Logging out bumps `tokenVersion` too, so every token of that user
  stops working, on every device. The password does not change.
- The store only ever gets a password hash, never the password.
- `register` stores the request's `aboutMe` (already trimmed by the
  contract), or `""` when it has none. `StoredUser` does not hold it; the
  store keeps it beside the user (`findAboutMe`, `setAboutMe`).
- `aboutMe` and `updateAboutMe` give the token's user's name and About
  Me. Updating does not bump `tokenVersion`, so every token keeps working.
- `updateName` replaces the token's user's name through `setName` and
  returns the updated `User`. Updating the name does not bump
  `tokenVersion`, so every token keeps working.

Failed log ins (issue #100):

`logIn` lowercases the email, then counts the failures stored for it in the 15 minutes before `now()` (`countLoginFailures`). With 5 or more it returns `invalid_credentials` without checking the password. Otherwise it checks as before; a wrong password, or an email with no account, stores one failure at `now()` (`insertLoginFailure`). A right password clears the email's failures (`clearLoginFailures`), whether or not the email is verified; an unverified email still gets `email_not_verified` (ACC-16). A failure counts while it is less than 15 minutes old: one stored at 12:00:00.000 counts at 12:14:59.999 and not at 12:15:00.000.

Calls at the same time may each pass the count before any of them stores its failure, so a burst can get a few more tries than 5. That is accepted (see Open questions).

### Error modes

| Situation                                                         | Result                                                                                                                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Register an email that exists, in any case                        | `{ ok: false, code: "email_taken" }`                                                                                                 |
| Log in with a wrong password or unknown email                     | `{ ok: false, code: "invalid_credentials" }`                                                                                         |
| Token malformed, wrongly signed, expired or from an older version | `authenticate` returns `undefined`; `changePassword`, `logOut`, `aboutMe`, `updateAboutMe` and `updateName` return `unauthenticated` |
| Wrong `currentPassword`                                           | `{ ok: false, code: "invalid_credentials" }`, nothing changes                                                                        |
| The store throws                                                  | The error is passed on to the caller                                                                                                 |

### Configuration

- `jwtSecret`: at least 32 characters. `server.ts` reads it from
  `JWT_SECRET` through `parseEnv`.
- `passwords`: a `PasswordHasher` (`specs/modules/password.md`).
  `server.ts` passes `createPasswordHasher(productionSettings)`; tests pass
  the cheap `testPasswords` from `src/testing/`.

## Examples

Unit tests use the shared in-memory `AccountStore` (`src/testing/`), a
fixed clock, a fixed test secret and the cheap test hasher. Unless an example says otherwise, the
store marks new users verified (`verifyOnInsert`), as if they had used
their link.

### ACC-1: Register returns the new user with the email lowercased

- **Input:** `register({ name: "Ada Lovelace", email: "Ada@Example.com", password: "correct horse battery" })`
- **Expected:** `ok`, a `User` with a UUID `id`, `name: "Ada Lovelace"`
  and `email: "ada@example.com"`

### ACC-2: Register refuses an email that exists in another case

- **Input:** register `ada@example.com`, then `ADA@example.com`
- **Expected:** the second gives `{ ok: false, code: "email_taken" }`

### ACC-3: Log in returns a JWT session that lasts 24 hours

- **Input:** `now()` is `2026-11-27T12:00:00.000Z`; log in with the
  registered email (in any case) and password
- **Expected:** `ok`, a valid `Session` with
  `expiresAt: "2026-11-28T12:00:00.000Z"`

### ACC-4: Log in fails the same way for a wrong password and an unknown email

- **Input:** log in as a registered user with a wrong password; log in as
  `nobody@example.com`
- **Expected:** both `{ ok: false, code: "invalid_credentials" }`

### ACC-5: Authenticate accepts the token it issued and nothing else

- **Input:** `authenticate` with the token from a log in; with
  `"not-a-jwt"`; with that token's last character changed; with a token
  made by a second `createAccounts` that has a different `jwtSecret`
- **Expected:** the logged-in `User`, with the name it registered with;
  then `undefined` three times

### ACC-6: A token stops working when it expires

- **Input:** log in at `2026-11-27T12:00:00.000Z`; `authenticate` at
  `2026-11-28T11:59:59.000Z` and at `2026-11-28T12:00:00.000Z`
- **Expected:** the `User`; `undefined`

### ACC-7: Change password replaces the password and returns a new session

- **Input:** `changePassword(token, { currentPassword: old, newPassword: "tr0ub4dor & 3 more" })`
- **Expected:** `ok` with a valid `Session`; logging in with the new
  password succeeds and with the old one gives `invalid_credentials`

### ACC-8: Change password with a wrong current password changes nothing

- **Input:** `changePassword(token, { currentPassword: "wrong password", newPassword: ... })`
- **Expected:** `{ ok: false, code: "invalid_credentials" }`; the old
  password still logs in and `token` still authenticates

### ACC-9: Change password needs a valid token

- **Input:** `changePassword` with `"not-a-jwt"`, and with an expired token
- **Expected:** `{ ok: false, code: "unauthenticated" }` each time

### ACC-10: Change password ends the user's older tokens only

- **Input:** user A logs in twice (`T1`, `T2`), user B once (`T3`); A
  changes the password with `T1` and gets `T4`
- **Expected:** `authenticate` gives `undefined` for `T1` and `T2`, A for
  `T4`, B for `T3`

### ACC-11: The store never sees a password

- **Input:** register, log in and change the password, recording every
  value the in-memory store receives
- **Expected:** no recorded value contains the old or the new password

### ACC-14: Log out ends every token of that user only

- **Input:** user A logs in twice (`T1`, `T2`), user B once (`T3`);
  `logOut(T1)`
- **Expected:** `{ ok: true, value: null }`; `authenticate` gives
  `undefined` for `T1` and `T2` and B for `T3`; A logs in again with the
  same password and the new token authenticates

### ACC-15: Log out needs a valid token

- **Input:** `logOut` with `"not-a-jwt"`, and with a token after it has
  expired
- **Expected:** `{ ok: false, code: "unauthenticated" }` each time

### ACC-16: Log in needs a verified email

- **Input:** register Ada and do not verify; log in with her password;
  log in with a wrong password; `markEmailVerified` on the store, then
  log in with her password
- **Expected:** `{ ok: false, code: "email_not_verified" }`;
  `{ ok: false, code: "invalid_credentials" }`; `ok` with a `Session`

### ACC-17: Register keeps the About Me

- **Input:** register Ada with `aboutMe: "I write notes."`, log in,
  `aboutMe(token)`
- **Expected:** `ok` with `{ name: "Ada Lovelace", aboutMe: "I write notes." }`

### ACC-18: Register without an About Me gives an empty one

- **Input:** register Ada with no `aboutMe`, log in, `aboutMe(token)`
- **Expected:** `ok` with `{ name: "Ada Lovelace", aboutMe: "" }`

### ACC-19: Update replaces the About Me and keeps the session

- **Input:** register and log in Ada; `updateAboutMe(token, { aboutMe: "New" })`;
  then `aboutMe(token)`, `authenticate(token)` and log in with her password
- **Expected:** `ok` with `{ name: "Ada Lovelace", aboutMe: "New" }`
  twice; Ada's `User`; `ok` with a `Session`

### ACC-20: Update changes only that user's About Me

- **Input:** users A (`aboutMe: "A"`) and B (`aboutMe: "B"`) log in; A
  calls `updateAboutMe` with `"A2"`; `aboutMe` with B's token
- **Expected:** B's About Me is still `"B"`

### ACC-21: About Me needs a valid token

- **Input:** `aboutMe` and `updateAboutMe` with `"not-a-jwt"`, and with a
  token after it has expired
- **Expected:** `{ ok: false, code: "unauthenticated" }` each time

### ACC-22: Update name replaces the name and keeps the session

- **Input:** register Ada with `aboutMe: "I write notes."` and log in; `updateName(token, { name: "Ada King" })`; then `authenticate(token)`, `aboutMe(token)` and log in with her password
- **Expected:** `ok` with Ada's `User`, same `id` and `email`, `name: "Ada King"`; the same `User`; `{ name: "Ada King", aboutMe: "I write notes." }`; `ok` with a `Session`

### ACC-23: Update name changes only that user's name

- **Input:** users A and B log in; A calls `updateName` with `"New A"`; `authenticate` with B's token
- **Expected:** B's `User` with the name B registered with

### ACC-24: Update name needs a valid token

- **Input:** `updateName` with `"not-a-jwt"`, and with a token after it has expired
- **Expected:** `{ ok: false, code: "unauthenticated" }` each time, and the stored name is unchanged

### ACC-25: Five wrong passwords refuse the right one

- **Input:** a verified Ada; log in with a wrong password 5 times, then with her right password, all at `2026-12-21T12:00:00.000Z`
- **Expected:** six times `{ ok: false, code: "invalid_credentials" }`; the password hasher is asked to verify 5 times, not 6

### ACC-26: A failure stops counting after 15 minutes

- **Input:** a verified Ada; one wrong password at `2026-12-21T12:00:00.000Z` and 4 at `12:05:00.000Z`; log in with her right password at `12:14:59.999Z`, then at `12:15:00.000Z`
- **Expected:** `{ ok: false, code: "invalid_credentials" }`; `ok` with a `Session`

### ACC-27: Failures count by email, for any case and for an email with no account

- **Input:** a verified Ada and a verified Grace; 5 wrong passwords as `ADA@Example.com`; 5 log ins as `nobody@example.com`; then, at the same `now()`, Ada, Grace and `nobody@example.com` log in (Ada and Grace with their right passwords)
- **Expected:** Ada `invalid_credentials`; Grace `ok`; `nobody@example.com` `invalid_credentials`, and the store holds 5 failures for `nobody@example.com`, not 6

### ACC-28: A right password clears the failures

- **Input:** a verified Ada; 4 wrong passwords, her right password, then 4 more wrong passwords and her right password, all at the same `now()`; separately, an unverified Grace with 4 wrong passwords, her right password, then 4 more wrong passwords and her right password
- **Expected:** Ada's two right passwords both give `ok`; Grace's both give `email_not_verified`

## Invariants

### ACC-12: Whoever registers can log in

For every valid `RegisterRequest`, registering and then logging in with
the same password and the email in upper case gives `ok`. (Few runs:
hashing is slow.)

### ACC-13: Every log in gets a new token

For any number of log ins (2 to 5) by one user at the same `now()`, all
the tokens differ.

## Safeguards

- `logIn` does the same hashing work whether or not the email has an
  account (the stand-in hash for an unknown email comes from the same
  `passwords` hasher), so response time does not reveal which emails exist: timing
  tests are not deterministic.

## Open questions

- None. Answers are in `specs/product/users.md`.
