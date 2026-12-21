# Email the user when their password is reset plan

**Issue:** #113 **Goal:** after a successful password reset, email the account's address a short "Your password was changed" notice with no link, no token and no password, without letting a failed send undo the reset.
**Architecture:** `confirm` in `apps/api/src/password-reset.ts` sends the email through the existing `Mailer` seam after `store.inOneStep(...)` has returned `ok`, never inside the step. A send that throws is caught, reported once through a new `log` dependency with only the error's `name`, and `confirm` still returns `ok`. `server.ts` passes a `log` that writes to `console.error`.
**Specs:** `specs/product/password-reset.md` (RESET-6), `specs/modules/password-reset.md` (PRESET-9 to PRESET-11, the `confirm` row, Error modes, `PasswordResetDeps.log`)

## Global constraints

- Subject is exactly `"Your password was changed"`; the email goes to the user's **stored** email (`user.email` from `findUserById`), never a value from the request.
- The body is plain text, holds no `http`, no link, no token, no password.
- The send happens after `inOneStep` has resolved with `ok`; nothing about it runs inside the step.
- Log message is exactly `` `A password changed email failed: ${name}` ``, where `name` is `error.name` when `error instanceof Error`, else `"unknown error"`. No other text.
- `confirm` awaits the send (inside its own `try/catch`) before it returns, so tests and the HTTP response see the email already handed to the mailer.
- No migration, no contract, no web change. Spec requirement text matches the issue word for word (`check:spec-matches-issue`).
- Commands: `pnpm format:check`, `pnpm check`, `pnpm check:spec-ids`, `pnpm check:todos`, `pnpm test:e2e`.

## Requirements

### RESET-6: A reset sends a "password changed" email (product), tracer bullet

Ada (a fresh `ada-<uuid>@example.com`, registered and verified) gets a reset link with token `K`. Before confirming, the test notes that her mailbox holds 0 emails with subject `"Your password was changed"`. Confirm with `K` and `"a brand new password"` gives `204`; then exactly one email with that subject reaches her address; its text has no `http` and not `K`. Confirm with `K` again gives `400` with `code: "invalid_token"`. Then she asks for another reset and the test waits for that second reset email to arrive (a marker that the api's earlier mail has been delivered); her "password changed" count is still exactly 1.

Kills: no email sent at all. Kills: the email is sent on the rejected second confirm too (count 2). Kills: the subject is `"Reset your password"` or another string. Kills: the body reuses the reset link or the token. Kills: the send is not awaited and its rejection is unhandled, crashing the api process or losing the email before the 204.

### PRESET-9: A successful confirm emails the user once, without the link (module)

Ada and Grace registered; Ada asks for a reset; `mailer.sent` is emptied; `confirm(<token>, "a brand new password")` gives `{ ok: true, value: null }`. `mailer.sent` then holds exactly one email: `to: "ada@example.com"`, `subject: "Your password was changed"`, text non-empty and containing none of `http`, `web.test`, `reset-password`, the token, `"a brand new password"`. No email to `grace@example.com`. `log` was never called. A second check over a store whose `inOneStep` is wrapped to set an "in step" flag while its work runs: the mailer's `send` for this email sees the flag off.

Kills: sends twice (once per write, or once in and once after the step). Kills: sends to every user or to the wrong user. Kills: the body holds the link (`web.test/reset-password?...` without `http`) or the token or the new password. Kills: the send is put inside the step after `setPasswordHash`, with its own `try/catch` (flag on). Kills: `log` called on success.

### PRESET-10: No email when nothing changed (module)

Three cases, each starting with an emptied `mailer.sent`, each checking that no email with subject `"Your password was changed"` was sent and that `log` was never called:

| Case          | Input                                                                                   | Expected                                                            |
| ------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| unknown token | `confirm("never-sent", "a brand new password")`                                         | `{ ok: false, code: "invalid_token" }`                              |
| expired       | Ada asks at `2026-12-21T12:00:00.000Z`; clock moved to exactly `13:00:00.000Z`; confirm | `{ ok: false, code: "invalid_token" }`                              |
| store fails   | Ada asks; store's `setPasswordHash` rejects once with an `Error`; confirm               | `confirm` rejects with that error; Ada's old password still logs in |

Kills: the email is sent before the step or before the expiry check. Kills: the email is sent in a `finally` or regardless of the step's result. Kills: a `try/catch` that also swallows the store's error (confirm resolves instead of rejecting, or `log` is called). Kills: the send placed before `setPasswordHash` inside the step.

### PRESET-11: A failed "password changed" email does not undo the reset (module)

Ada asks for a reset with the normal fake mailer; then the mailer's `send` is replaced by one that rejects every call. Case A: rejects with an `Error` whose `name` is `"MailRejected"` and whose message is `"554 refused ada@example.com"`. `confirm(<token>, "a brand new password")` gives `{ ok: true, value: null }`; logging in with `"a brand new password"` gives `ok`, with the old password `invalid_credentials`; `log` was called exactly once, with exactly `"A password changed email failed: MailRejected"`. Case B (Error modes row, same requirement): `send` rejects with the string `"ada@example.com refused"` (not an `Error`); `confirm` gives `ok`, the new password logs in, and `log` was called exactly once with exactly `"A password changed email failed: unknown error"`.

Kills: the mailer error is passed on (confirm rejects). Kills: the send runs inside the step without a catch, so the step rolls back and the old password still works. Kills: the log message includes `error.message` or the recipient. Kills: `String(error)` or `error.constructor.name` used for the name (`"Error"` instead of `"MailRejected"`). Kills: a non-`Error` throw logged as its own text, or not caught at all. Kills: `log` called twice (once per retry or once per catch layer).

## Safeguards

- `server.ts` passes a `log` that writes to `console.error`: the server's wiring has no fast test; typecheck proves `log` is passed, and RESET-6 proves the server still sends mail.
- The body says to contact support if the user did not make the change: wording is checked in review, not by a test (the issue does not fix the words).
- Tokens and the stored hash: unchanged, as in the existing spec safeguards.

## Contracts

None. The `Email` shape (`apps/api/src/mailer.ts`) and `PasswordResetDeps` are internal to `apps/api`.

## File map

| File                                           | Change            | Responsibility                                                                                                                 |
| ---------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `apps/api/src/password-reset.ts`               | modify            | `PasswordResetDeps.log` (landed as a stub); `confirm` sends the "password changed" email after the step and logs a failed send |
| `apps/api/src/server.ts`                       | modify (landed)   | passes `log: (message) => { console.error(message); }`                                                                         |
| `apps/api/src/password-reset.test.ts`          | modify            | PRESET-9 to PRESET-11 tests; setup already passes `log: () => undefined` (landed so typecheck stays green)                     |
| `apps/api/src/password-reset-one-step.test.ts` | modify (landed)   | setup passes `log: () => undefined`; no new tests                                                                              |
| `tests/e2e/src/password-reset.spec.ts`         | modify            | RESET-6 test                                                                                                                   |
| `specs/product/password-reset.md`              | modified (landed) | RESET-6 `[draft]`; "out of scope" line about this email removed                                                                |
| `specs/modules/password-reset.md`              | modified (landed) | PRESET-9 to 11 `[draft]`, `confirm` row, Error modes, `log`                                                                    |

## Tasks

### Task 1: The "password changed" email in `confirm`

- **Files:** modify `apps/api/src/password-reset.ts`; test `apps/api/src/password-reset.test.ts`.
- **Requirements:** PRESET-9, PRESET-10, PRESET-11.
- **Interfaces:**
  - Consumes: `AccountStore.inOneStep`, `findUserById`, `setPasswordHash`, `clearLoginFailures`; `Mailer.send({ to, subject, text }): Promise<void>`; `fakeAccountStore`, `fakeMailer`, `testPasswords`, `createAccounts` (existing).
  - Produces: `PasswordResetDeps` with `log: (message: string) => void` (already landed). `createPasswordReset` and `PasswordReset` keep their signatures.
- **Proves:** as in the PRESET-9 to 11 requirement sections above. Observations go through `confirm`'s result, `mailer.sent`, a recording `log` (an array of messages), logins through `createAccounts` over the same store, and for the "in step" check a wrapper around the fake store's `inOneStep`. To make the mailer reject, the test passes its own `Mailer` object (spread of `fakeMailer()` with `send` overridden after the reset request), since `fake-mailer.ts` is locked.
- **Kills:** the Kills lines of PRESET-9, PRESET-10, PRESET-11.
- **Approach:** `inOneStep` returns the user's stored email with the result (or `confirm` keeps it in a variable set inside the step); after the step resolves `ok`, `try { await mailer.send(...) } catch (error) { log(...) }`. The existing `InvalidToken` catch must not wrap the send.

### Task 2: RESET-6 end to end

- **Files:** test `tests/e2e/src/password-reset.spec.ts`. No production change beyond Task 1 (`server.ts` wiring already landed).
- **Requirements:** RESET-6.
- **Interfaces:** Consumes `emailsTo(request, address)` from `tests/e2e/src/mail.ts` and the spec file's own helpers (`registerVerified`, `resetToken`, `confirmReset`, `waitForResetEmails`, `errorCode`).
- **Proves:** as in the RESET-6 section. "The mail catcher is emptied" is done by counting: every test uses a fresh address, so the count of `"Your password was changed"` emails to it before confirming is 0; nothing is deleted from Mailpit. "No further email arrives" is proved by waiting for a later reset email to the same address and then counting.
- **Kills:** the Kills lines of RESET-6.

## Review Focus

1. **A mailer that fails after the password is stored** (SMTP down, refusal): the user's new password must work and the response is still 204/`ok`. Covered by PRESET-11 case A.
2. **A thrown value that is not an `Error`** (a library rejecting with a string or object): must be caught and logged as `"unknown error"`, never crash confirm or leak the value. Covered by PRESET-11 case B.
3. **The error message naming the recipient** (SMTP refusals often do): must not reach the log. Covered by PRESET-11 case A (message holds `ada@example.com`; exact log string).
4. **A reset that is refused or that fails to write** (bad, expired, or used token; database error): no "password changed" email, and the database error is still passed on, not swallowed by the new `try/catch`. Covered by PRESET-10 and RESET-6's second confirm.
5. **The existing reset flow keeps working**: the reset email, one-use links and the one-step rollback. Covered by the existing PRESET-1 to PRESET-8, RESET-1 to RESET-5 and the one-step tests, which must stay green unchanged except the `log` line in setup.

## Rulings

- Ruling (what): `confirm` awaits the "password changed" send before returning, inside its own `try/catch` — the issue says the email must not hold or undo the _change_, not the response; awaiting keeps `log` calls and Mailpit counts deterministic for tests, and matches how `request` awaits its send — if wrong, a slow SMTP server delays the 204 by its timeout; moving to fire-and-forget later is a small change.
- Ruling (what): "the mail catcher is then emptied" in RESET-6 is done by counting emails to a fresh per-test address, not by deleting Mailpit messages — deleting would race other E2E tests that run in parallel against the same Mailpit — if wrong, nothing observable differs for the requirement.
- Ruling (what): "no further email arrives" is proved by asking for another reset and waiting for that reset email before counting — Mailpit cannot prove absence; a later email from the same api is a marker — if wrong, a very slow wrong send could slip past; it would still fail PRESET-10's unit check.
- Ruling (how): `log` is a required field of `PasswordResetDeps`, as the issue writes it; to keep `pnpm check` green at the plan commit, the planner added `log: () => undefined` to the two existing test setups and the `console.error` wiring in `server.ts` (one line the spec fixes) — if wrong, the implementer can move the wiring; no behaviour depends on where it was written.
- Ruling (how): the spec front matter `issue:` moves from 105 to 113 in both specs, matching how earlier spec issues were recorded — if wrong, the orchestrator's approval lookup points at the wrong issue and would flag it.
- Ruling (how): the extra checks beyond the spec examples (the `web.test`/`reset-password` text check, the "in step" flag, `log` never called on success or refusal, PRESET-11 case B with a non-`Error`) live in the Proves lines, not in the spec text, because the spec text must match the issue word for word — if wrong, the spec under-describes the tests; the Error modes row already states case B's rule.
- Ruling (what): the product spec's "Out of scope" line about this email is removed and the Open questions line annotated, since #113 now delivers it — if wrong, a stale line contradicts RESET-6.

## Critic
