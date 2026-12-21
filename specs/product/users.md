---
id: USER
status: approved
issue: 105
contracts:
  [
    ApiError,
    RegisterRequest,
    User,
    LogInRequest,
    Session,
    ChangePasswordRequest,
    UpdateNameRequest,
  ]
---

# User accounts

## Why

People need an account on the api: they register with a name, an email
and a password, log in to get a signed token (a JWT), and change their password and their name. Later
endpoints use the token, sent as `Authorization: Bearer <token>`, to know
who is calling.

Anyone can try passwords for an email as fast as they like (`POST /sessions`), so a script can guess a weak password. After 5 wrong passwords for one email within 15 minutes, logging in as that email is refused until the oldest of them is 15 minutes old, even with the right password. The answer while refused is the same `401 invalid_credentials` as a wrong password, so it does not say whether the account exists or the email is held back (USER-5). It counts for any email, with an account or without, so a caller cannot tell them apart by the limit either.

## Requirements

In USER-15 to USER-19, "Ada" is a verified account for `Ada Lovelace`
with the password `correct horse battery`. In USER-19, `<NUL>` stands for
the null character, U+0000.

### USER-1: A new user can register

- **Given** no account exists for `ada@example.com`
- **When** a caller sends `POST /users` with a `RegisterRequest` body
  `{ name: "Ada Lovelace", email: "ada@example.com", password: "correct horse battery" }`
- **Then** it gets status `201` and a `User` body with a new `id`,
  `name: "Ada Lovelace"` and `email: "ada@example.com"`, and the body
  holds no password or hash

### USER-2: Registering an email that is taken fails

- **Given** an account exists for `ada@example.com`
- **When** a caller registers `Ada@Example.com` with any valid password
- **Then** it gets status `409` and an `ApiError` with
  `code: "email_taken"` (emails compare without case)

### USER-3: Registering with an invalid body fails

- **Given** the api is running
- **When** a caller registers with a body that is not a valid
  `RegisterRequest`: a missing or blank name, a name longer than 100
  characters, a malformed email, a password shorter than 15 or longer
  than 128 characters, a missing field, or a body that is not JSON
- **Then** it gets status `400` and an `ApiError` with
  `code: "validation_failed"`, and no account is created

### USER-4: A registered user can log in

- **Given** `ada@example.com` registered with `correct horse battery` and
  verified the email (`specs/product/email-verification.md`)
- **When** a caller sends `POST /sessions` with a `LogInRequest` body
  `{ email: "ada@example.com", password: "correct horse battery" }`
- **Then** it gets status `200` and a `Session` body with a `token` (a JWT)
  and an `expiresAt` 24 hours later, and the token works on
  `PUT /users/me/password`

### USER-5: Logging in with wrong credentials does not say which part was wrong

- **Given** `ada@example.com` registered with `correct horse battery`
- **When** a caller logs in with the right email and a wrong password, or
  with an email that has no account
- **Then** both get status `401` and an `ApiError` with
  `code: "invalid_credentials"`, and the two bodies are identical

### USER-6: A logged-in user can change their password

- **Given** `ada@example.com` is logged in with token `T`
- **When** a caller sends `PUT /users/me/password` with
  `Authorization: Bearer T` and a `ChangePasswordRequest` body
  `{ currentPassword: "correct horse battery", newPassword: "tr0ub4dor & 3 more" }`
- **Then** it gets status `200` and a new `Session` body; after that, logging in with the new
  password succeeds and logging in with the old one fails with
  `invalid_credentials`

### USER-7: Changing the password needs the current password

- **Given** `ada@example.com` is logged in with token `T`
- **When** a caller changes the password with token `T` and a wrong
  `currentPassword`
- **Then** it gets status `401` and an `ApiError` with
  `code: "invalid_credentials"`, and the old password still logs in

### USER-8: Changing the password needs a valid session

- **Given** the api is running
- **When** a caller sends `PUT /users/me/password` with no `Authorization`
  header, with a value that is not a JWT, or with a JWT the api did not
  sign (wrong signature)
- **Then** it gets status `401` and an `ApiError` with
  `code: "unauthenticated"`

### USER-9: Changing the password ends every older token

- **Given** `ada@example.com` is logged in twice, with tokens `T1` and `T2`
- **When** the user changes the password using `T1`, and gets a new token
  `T3` in the response
- **Then** changing the password with `T1` or `T2` gets `401` and
  `code: "unauthenticated"`, and `T3` works

### USER-10: The new password must follow the password rules

- **Given** `ada@example.com` is logged in with token `T`
- **When** a caller changes the password with a `newPassword` shorter than
  15 characters
- **Then** it gets status `400` and an `ApiError` with
  `code: "validation_failed"`, and the old password still logs in

### USER-11: A logged-in user can read their own account

- **Given** `ada@example.com` registered with the name `Ada Lovelace` and
  is logged in with token `T`
- **When** a caller sends `GET /users/me` with `Authorization: Bearer T`
- **Then** it gets status `200` and a `User` body with
  `name: "Ada Lovelace"` and `email: "ada@example.com"`

### USER-12: Reading your own account needs a valid session

- **Given** the api is running
- **When** a caller sends `GET /users/me` with no `Authorization` header,
  with a value that is not a JWT, or with a JWT the api did not sign
- **Then** it gets status `401` and an `ApiError` with
  `code: "unauthenticated"`

### USER-13: Logging out ends every session of that user

- **Given** `ada@example.com` is logged in twice, with tokens `T1` and
  `T2`, and `grace@example.com` is logged in with token `T3`
- **When** a caller sends `DELETE /users/me/sessions` with
  `Authorization: Bearer T1`
- **Then** it gets status `204` with no body; after that, `GET /users/me`
  with `T1` or `T2` gets `401` and `code: "unauthenticated"`, `T3` still
  works, and Ada can log in again with her password

### USER-14: Logging out needs a valid session

- **Given** the api is running
- **When** a caller sends `DELETE /users/me/sessions` with no
  `Authorization` header, or with a value that is not a JWT
- **Then** it gets status `401` and an `ApiError` with
  `code: "unauthenticated"`

Expired tokens are rejected too; that is checked in
`specs/modules/accounts.md` (ACC-6, ACC-9), because an E2E test cannot wait
24 hours.

### USER-15: A logged-in user can change their name

- **Given** Ada is logged in twice, with tokens `T1` and `T2`
- **When** a caller sends `PUT /users/me/name` with `Authorization: Bearer T1` and an `UpdateNameRequest` body `{ name: "  Ada King  " }`
- **Then** it gets status `200` and a `User` body with the same `id` and `email` and `name: "Ada King"`; `GET /users/me` gives that `User` with `T1` and with `T2`; `GET /users/me/about` gives `name: "Ada King"` and the same About Me as before; `correct horse battery` still logs in

### USER-16: The new name must follow the name rules

- **Given** Ada is logged in with token `T`
- **When** a caller sends `PUT /users/me/name` with token `T` and a `name` of `""`, of three spaces, and of 101 characters
- **Then** each gets status `400` and an `ApiError` with `code: "validation_failed"`, and `GET /users/me` still gives `Ada Lovelace`; a `name` of 100 characters gets `200`

### USER-17: Changing the name cannot change anything else

- **Given** Ada is logged in with token `T`
- **When** a caller sends `PUT /users/me/name` with token `T` and `{ name: "Eve" }` plus `email: "eve@example.com"`; plus `password: "a whole new password"`; plus `aboutMe: "x"`
- **Then** each gets status `400` and `code: "validation_failed"`; the name, email and About Me are unchanged and `correct horse battery` still logs in

### USER-18: Changing the name needs a valid session

- **Given** the api is running
- **When** a caller sends `PUT /users/me/name` with a valid body and no `Authorization` header, with a value that is not a JWT, or with a JWT the api did not sign
- **Then** it gets status `401` and an `ApiError` with `code: "unauthenticated"`

### USER-19: A name or About Me with a null character is refused

- **Given** the api is running and Ada is logged in with token `T`
- **When** a caller registers a fresh email with the name `A<NUL>da`; registers it with the name `Ada` and the `aboutMe` `x<NUL>y`; and sends `PUT /users/me/name` with token `T` and the name `Ada<NUL>`
- **Then** each gets status `400` and an `ApiError` with `code: "validation_failed"`; registering the fresh email with the name `Ada` and no `aboutMe` then gets `201`, so no account was made before; and `GET /users/me` with `T` still gives `Ada Lovelace`

### USER-20: Five wrong passwords hold an email back

- **Given** `ada@example.com` and `grace@example.com` registered and verified their emails
- **When** a caller logs in as `ada@example.com` with a wrong password 5 times, one after the other, then with her right password, using `ADA@example.com` for the last two; then as `grace@example.com` with her right password
- **Then** all 6 answers for Ada are status `401` with an `ApiError` body `code: "invalid_credentials"`, and the 6 bodies are identical; Grace gets status `200` and a `Session`

When 15 minutes have passed, Ada can log in again; that is checked in `specs/modules/accounts.md`, because an E2E test cannot wait 15 minutes.

## Out of scope

- Password reset by email is its own spec:
  `specs/product/password-reset.md`.
- Ending one session only: logging out ends them all (USER-13).
- Email verification is its own spec:
  `specs/product/email-verification.md`.
- Rate limiting for each caller or IP address (USER-20 limits by email).
- Checking passwords against breach lists.
- Roles and permissions.

## Open questions

Answered by Temitope, 2026-11-27:

- Auth: a signed JWT (HS256) sent as a bearer token; no session table.
  Each user has a token version; a password change bumps it, which ends
  every older token (USER-9).
- Token lifetime: 24 hours, no refresh.
- Password rules: 15 to 128 characters, counted as Unicode code points;
  any characters; no composition rules. Passwords are normalized with
  Unicode NFKC before hashing.
- Email: compared without case, stored lowercased. (Changed 2026-11-28:
  a verification email is now sent; see
  `specs/product/email-verification.md`.)
- Registering a taken email answers `409 email_taken`, accepting that it
  reveals the email has an account.
- Registering returns only the `User`; the caller logs in next.
- Name: one display name, required, 1 to 100 characters after trimming
  outer spaces, any characters but U+0000, not unique.
- None open.

Answered by Temitope, 2026-12-20, by approving issue #94:

- A name or About Me with a null character (U+0000) is refused with
  `400 validation_failed` instead of having the character removed, so
  the api never stores something other than what was sent (USER-19).

Answered for the web app (spec approved by Temitope, 2026-11-28):

- Logging out bumps the user's token version, the same way a password
  change does, so it ends every session of that user on every device
  (agreed by Temitope, 2026-11-28).
  This needs no new table. Ending only the current session would need a
  list of revoked tokens (`jti`) kept until they expire.
- `GET /users/me` gives the web app the name to show, because a `Session`
  holds only the token.
- The token stays a bearer token in the `Authorization` header, not a
  cookie, so the web app and the api can be deployed to different origins
  (`specs/product/web-access.md`; agreed by Temitope, 2026-11-28).

Proposed answers, approved with issue #86 by Temitope, 2026-12-20:

- The name has its own page, like the password, instead of a second text box on "Edit personal details": ABOUT-10 says that page has one text box, and it stays true.
- The new name may equal the current one; saving it changes nothing.
- `/change-name` is not in the menu. It is opened from "Edit personal details".

Proposed answers, approved with issue #100 by Temitope, 2026-12-21:

- The limit is per email, not per caller or IP address; a limit per caller is separate work. A caller can hold back someone else's email for 15 minutes by guessing wrong on purpose; that is accepted for now, and the hold ends by itself.
- Being held back looks exactly like a wrong password, so the web app still shows its usual "wrong email or password" message. There is no lockout email.
- Calls at the same time can get a few more than 5 tries. Making the count and the store one step is left out to keep the change small.
- Old rows in `login_failures` are not deleted; a clean-up is separate work.
