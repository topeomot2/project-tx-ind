---
id: RESET
status: approved
issue: 113
contracts: [ApiError, RequestPasswordResetRequest, ResetPasswordRequest]
---

# Password reset by email

## Why

A user who forgets their password has no way back in. They should be able to ask for a reset link by email, and use it once, within an hour, to set a new password. Setting it ends every session, so whoever had the old password is logged out. Asking never says whether an account exists. After a reset, the account's address gets an email saying so, so a reset its owner did not ask for does not go unnoticed.

## Requirements

A **reset link** is the web app's address `<WEB_URL>/reset-password?token=<token>`, sent in a plain-text email. Tests read the email from the mail catcher (Mailpit) in `compose.yaml`. "Ada" is a registered account for `ada@example.com` with a verified email.

### RESET-1: Asking for a reset emails a link

- **Given** `ada@example.com` registered and verified her email
- **When** a caller sends `POST /password-resets` with a `RequestPasswordResetRequest` body `{ email: "ADA@example.com" }`
- **Then** it gets status `202` with no body, and one email reaches `ada@example.com` with subject `"Reset your password"` and a link `<web url>/reset-password?token=<token>`

### RESET-2: Asking does not say whether an account exists

- **Given** `nobody@example.com` has no account
- **When** a caller asks for a reset for it
- **Then** it gets status `202` with no body, the same as RESET-1, and no email is sent

### RESET-3: The link sets a new password and ends every session

- **Given** Ada is logged in with token `T` and got a reset link with token `K`
- **When** a caller sends `POST /password-resets/confirm` with a `ResetPasswordRequest` body `{ token: K, password: "a brand new password" }`
- **Then** it gets status `204` with no body; `T` now gets `401` on `GET /users/me`; logging in with the old password gets `401 invalid_credentials`; logging in with the new one gets `200` and a `Session`

### RESET-4: A link works once

- **Given** Ada set a new password with token `K`
- **When** a caller confirms with `K` again, or with a token the api never sent
- **Then** each gets status `400` and an `ApiError` with `code: "invalid_token"`, and the password from the first use still logs in

### RESET-5: The new password must follow the password rules

- **Given** Ada got a reset link with token `K`
- **When** a caller confirms with `K` and a password shorter than 15 characters, then with `K` and a valid password
- **Then** the first gets status `400` and an `ApiError` with `code: "validation_failed"`, and the old password still logs in; the second gets `204`

Links expire an hour after they are sent; that is checked in `specs/modules/password-reset.md`, because an E2E test cannot wait an hour.

### RESET-6: A reset sends a "password changed" email

- **Given** Ada got a reset link with token `K`, and the mail catcher is then emptied
- **When** a caller confirms with `K` and a valid new password, then confirms with `K` again
- **Then** the first gets `204`, and Ada's mailbox holds exactly one new email: to `ada@example.com`, subject `"Your password was changed"`, whose text holds no `http` address and not `K`; the second gets `400 invalid_token` and no further email arrives

## Out of scope

- The web pages ("Forgot password?" and `/reset-password`): separate work. Until then the emailed link reaches a page the web app does not have yet.
- A limit on how often a reset can be asked for, like VERIFY-7's: separate work.
- Verifying the email: a reset works for unverified users too, and does not verify them.

## Safeguards

- The api stores only a SHA-256 hash of each token, so a copy of the database cannot reset a password: the hash is not visible through the api.
- Tokens are 32 random bytes from `crypto.randomBytes`, written in base64url: randomness cannot be checked by a fast test.

## Open questions

- None.

Approved with issue #113: after a successful reset, the account's address gets a short "your password was changed" email with no link and no token. Sending it can fail without undoing the reset.

Proposed answers, approved with issue #105:

- A link lasts one hour and works once; using it deletes the user's other reset links.
- It works for unverified users too, and does not verify their email: the link proves they can read the inbox, but verification stays its own flow.
- Asking for a reset has no limit yet. A limit like VERIFY-7's is separate work.
- Resetting clears the email's login failures (#100), so a user held back by wrong guesses can get back in.
- The web pages ("Forgot password?" and `/reset-password`) are separate work. Until then the emailed link reaches a page the web app does not have yet.
- No email tells the user their password was changed; that is separate work. (Issue #113 adds that email: RESET-6.)
