---
id: PRESET
status: approved
issue: 113
contracts: [User]
---

# Password reset

Where it lives: `apps/api/src/password-reset.ts`

## Purpose

Sends password reset links and uses them, built like `verification.ts`: makes a token, stores its hash with an expiry through the `AccountStore` seam, emails the link through the `Mailer` seam, and sets the new password when a token comes back. It knows nothing about HTTP; the routes in `specs/product/password-reset.md` call it.

## Interface

### Exports

| Export                | Kind     | Summary                                                                                  |
| --------------------- | -------- | ---------------------------------------------------------------------------------------- |
| `createPasswordReset` | function | `createPasswordReset({ store, mailer, now, webUrl, passwords, log })`: a `PasswordReset` |
| `PasswordReset`       | type     | `request(email)`, `confirm(token, password)` (below)                                     |

`PasswordReset` (both methods async):

| Method                     | Does                                                                                                                                                                                                                                                                                                                           | Returns                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| `request(email)`           | If a user has that email (in any case, verified or not), makes a token, stores its hash with `expiresAt` one hour after `now()`, and emails the link; otherwise nothing                                                                                                                                                        | `void`                          |
| `confirm(token, password)` | Takes the stored link (`takePasswordReset`); if it has not expired, hashes `password` with `passwords`, stores it with `setPasswordHash` (which ends every session, ACC-10), and clears the email's login failures (`clearLoginFailures`, #100); after that one step has committed, sends one "password changed" email (below) | `Result<null, "invalid_token">` |

After the one step that stores the new password has committed, `confirm` sends one email to the user's stored email, subject `"Your password was changed"`, a plain-text body saying the password was changed and to contact support if they did not do it. The body holds no link, no token and no password. The email is sent after the step, never inside it, so a slow or failing mailer cannot hold or undo the change.

Taking a link deletes every reset link of that user, so using one link makes the others useless too. The email: to the user's stored email, subject `"Reset your password"`, a plain-text body holding `<webUrl>/reset-password?token=<token>` once. Tokens are 32 bytes from `crypto.randomBytes`, base64url; the stored hash is SHA-256 of the token, as for verification. `server.ts` wires it with the same store, mailer, clock and `WEB_URL`, and the two routes in `app.ts` parse the bodies with `RequestPasswordResetRequestSchema` and `ResetPasswordRequestSchema` (`user-contracts.md`; `validation_failed` on a bad body) and answer as RESET-1 to RESET-5.

`AccountStore` gains (see `accounts.md`):

| Method                                                  | Does                                                                                                                                      |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `insertPasswordReset({ userId, tokenHash, expiresAt })` | Stores one reset link                                                                                                                     |
| `takePasswordReset(tokenHash)`                          | If the link is stored, deletes it and every other reset link of the same user, and returns `{ userId, expiresAt }`; otherwise `undefined` |

`Mailer` (`mailer.md`): `send({ to, subject, text })`. `passwords` is a `PasswordHasher` (`password.md`). `PasswordResetDeps` gains `log: (message: string) => void`; `server.ts` passes one that writes to `console.error`.

### Error modes

| Situation                                                    | Result                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unknown, used or expired token                               | `{ ok: false, code: "invalid_token" }`                                                                                                                                                                                                                                                    |
| The store, the mailer or the hasher throws                   | The error is passed on to the caller, except for the row below                                                                                                                                                                                                                            |
| The mailer throws while sending the "password changed" email | `confirm` still returns `{ ok: true, value: null }`, and calls `log` once with `` `A password changed email failed: ${name}` ``, where `name` is the error's `name` if it is an `Error`, else `"unknown error"`. The message holds nothing else (an SMTP refusal can name the recipient). |

### Configuration

- `webUrl`: the web app's base URL, such as `http://localhost:5173`, with no trailing `/`. `server.ts` reads it from `WEB_URL`.
- A link expires one hour after `now()` when it is sent: one sent at `12:00:00.000` works at `12:59:59.999` and not at `13:00:00.000`.

## Examples

Unit tests use the shared in-memory store, a fake mailer, the cheap `testPasswords` and a fixed clock.

### PRESET-1: Request emails one link to the user

- **Input:** a registered Ada; `request("Ada@Example.com")` with `webUrl: "http://web.test"`
- **Expected:** one email to `ada@example.com`, subject `"Reset your password"`, whose text holds exactly one `http://web.test/reset-password?token=<token>` with a non-empty token

### PRESET-2: Request sends nothing for an unknown email, and works for an unverified user

- **Input:** `request("nobody@example.com")`; then `request` for a registered, unverified Grace
- **Expected:** no email; one email to Grace

### PRESET-3: Confirm sets the new password and ends the old sessions

- **Input:** Ada logged in with token `T`; `request`, then `confirm(<token>, "a brand new password")`
- **Expected:** `{ ok: true, value: null }`; `authenticate(T)` is `undefined`; logging in with the new password gives `ok`; with the old one `invalid_credentials`

### PRESET-4: A link works once

- **Input:** `confirm` with the same token twice, the second time with another valid password; `confirm("never-sent", …)`
- **Expected:** `ok`, then `{ ok: false, code: "invalid_token" }`, and the first new password still logs in; `{ ok: false, code: "invalid_token" }`

### PRESET-5: A link expires after an hour

- **Input:** Ada and Grace each ask at `2026-12-21T12:00:00.000Z`; Ada confirms at `12:59:59.999Z`; Grace confirms at `13:00:00.000Z`
- **Expected:** `ok` for Ada; `{ ok: false, code: "invalid_token" }` for Grace, and her old password still logs in

### PRESET-6: Using one link makes the user's other links useless

- **Input:** Ada and Grace each ask twice; `confirm` with Ada's second token; then with Ada's first token, and with Grace's first token
- **Expected:** `ok`; `invalid_token` for Ada's first; `ok` for Grace's

### PRESET-7: A reset clears the email's login failures

- **Input:** a verified Ada with 5 wrong passwords (held back, ACC-25); `request`, `confirm` with a new password, then log in with it at the same `now()`
- **Expected:** the log in gives `ok`

### PRESET-8: The store never sees the token or the new password

- **Input:** `request`, then `confirm` with the emailed token and `"a brand new password"`, recording every value the store receives
- **Expected:** no recorded value contains the token or the password

### PRESET-9: A successful confirm emails the user once, without the link [draft]

- **Input:** Ada (stored as `ada@example.com`) and Grace registered; Ada asks for a reset; the fake mailer is cleared; `confirm(<token>, "a brand new password")`
- **Expected:** `ok`; exactly one email, to `ada@example.com`, subject `"Your password was changed"`; its text contains neither `http`, nor the token, nor `"a brand new password"`; no email to Grace

### PRESET-10: No email when nothing changed [draft]

- **Input:** `confirm("never-sent", …)`; `confirm` with a token past its expiry; `confirm` with a valid token while the store rejects `setPasswordHash`
- **Expected:** `invalid_token`, `invalid_token`, and a rejection; the fake mailer received no "password changed" email in any of them; the old password still logs in after the third

### PRESET-11: A failed "password changed" email does not undo the reset [draft]

- **Input:** Ada asks for a reset; the mailer then rejects every send with an error whose `name` is `"MailRejected"` and whose message holds `ada@example.com`; `confirm(<token>, "a brand new password")`
- **Expected:** `ok`; the new password logs in and the old one does not; `log` was called exactly once, with `"A password changed email failed: MailRejected"`, which does not contain `ada@example.com`

## Invariants

- None.

## Safeguards

- Tokens are 32 bytes from `crypto.randomBytes`, base64url: randomness cannot be checked by a fast test.
- The stored hash is SHA-256 of the token: PRESET-8 proves the token is not stored, but not which hash is used.
- `server.ts` passes a `log` that writes to `console.error`: the server's wiring has no fast test; typecheck proves `log` is passed.
- The "password changed" body says to contact support if they did not do it: its wording is checked in review, not by a test.

## Open questions

- None. Answers are in `specs/product/password-reset.md`.
