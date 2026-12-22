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

Ada (a fresh `ada-<uuid>@example.com`, registered and verified) gets a reset link with token `K`. Once that reset email has arrived, the test takes a baseline: the list of **all** emails to her address (any subject; the verification email and the one reset email). Confirm with `K` and `"a brand new password"` gives `204`; then exactly one new email reaches her address (baseline + 1, any subject), with subject `"Your password was changed"`; its text has no `http` and not `K`. Confirm with `K` again gives `400` with `code: "invalid_token"`. Then the test calls the spec file's `settle` and, for a further window of 2 seconds sampled about every 250 ms, the count of all emails to her address stays exactly baseline + 1 on every sample. No later reset is asked for Ada, so no email of hers is used as a marker.

Kills: no email sent at all. Kills: the email is sent on the rejected second confirm too, awaited or as an unawaited send that reaches Mailpit late (count baseline + 2 within the window). Kills: the subject is `"Reset your password"` or another string. Kills: the body reuses the reset link or the token.

RESET-6 runs over real SMTP with delivery that succeeds, so it does not prove the failure path: a send that is started without being awaited or caught would still return 204 and reach Mailpit in time. That mutant is assigned to PRESET-11's held send (module) and checked again over HTTP by the RESET-6 in-process test in `apps/api/src/app-password-reset.test.ts`, which holds and then refuses a fake mailer (204 only after the refusal, new password works). That HTTP test covers the route, not the SMTP adapter; the adapter's own rejection on refusal is covered by the existing `mailer.integration.test.ts` and `mailer-hang-up.test.ts`.

### PRESET-9: A successful confirm emails the user once, without the link (module)

Ada and Grace registered; Ada asks for a reset and the test saves her token; then Grace asks for a reset (so Grace is the most recent requester); only after Grace's request are `mailer.sent` emptied and the send-attempt count set to zero; Ada's token is confirmed: `confirm(<token>, "a brand new password")` gives `{ ok: true, value: null }`. `mailer.sent` then holds exactly one email: `to: "ada@example.com"`, `subject: "Your password was changed"`, text non-empty and containing none of `http`, `web.test`, `reset-password`, the token, `"a brand new password"`. No email to `grace@example.com` (and no attempt addressed to her). `log` was never called. Every `send` attempt is recorded (a wrapper around the fake mailer counts calls, not only `sent`): exactly one attempt after the clear.

Unverified: the same run for an Ada who registered and never verified her email gives the same one email to `ada@example.com`.

Commit gate: over a store whose `inOneStep` is wrapped so that, after the original `inOneStep` resolves, it waits on a test-controlled gate before returning (standing in for a commit still pending). The wrapper resolves a test-held "step ended" signal right after the original `inOneStep` resolves (so the callback has finished and the fake has committed) and before it awaits the gate. The test awaits that signal, then a few more macrotask turns (so anything the callback queued has run); at that point zero send attempts have been made and `confirm` has not resolved; the test opens the gate, `confirm` resolves `ok`, and exactly one send attempt was made.

Kills: sends twice (once per write, or once in and once after the step). Kills: sends to every user or to the wrong user. Kills: the notice goes to the user of the most recent reset request (Grace) instead of the user of the confirmed token. Kills: the callback starts the send after its last write, finishing later than a fixed wait (the test waits on the step-ended signal, not a turn count). Kills: the body holds the link (`web.test/reset-password?...` without `http`) or the token or the new password. Kills: the send is put inside the step after `setPasswordHash`, with its own `try/catch` (a send while the gate is closed). Kills: the step's callback starts the send (queued with `queueMicrotask`/`setTimeout`/unawaited promise) as its work returns, before `inOneStep` resolves (a send while the gate is closed). Kills: the notice is sent only when `user.emailVerified` is true (unverified case gets none). Kills: `log` called on success.

### PRESET-10: No email when nothing changed (module)

Each case starts with an emptied `mailer.sent` and a recording wrapper around `send`; each checks that **zero** send attempts were made by the `confirm` call (any subject) and that `log` was never called:

| Case          | Input                                                                                                                                                                                                                                                                    | Expected                                                                                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| unknown token | `confirm("never-sent", "a brand new password")`                                                                                                                                                                                                                          | `{ ok: false, code: "invalid_token" }`                                                                                                                                                                               |
| expired       | Ada asks at `2026-12-21T12:00:00.000Z`; clock moved to exactly `13:00:00.000Z`; confirm                                                                                                                                                                                  | `{ ok: false, code: "invalid_token" }`                                                                                                                                                                               |
| used token    | Ada asks; `confirm(token, "a brand new password")` gives `ok`; clear and reset the attempt count; `confirm(token, "another new password")`                                                                                                                               | `{ ok: false, code: "invalid_token" }`; `"a brand new password"` still logs in                                                                                                                                       |
| write fails   | Ada asks; store's `setPasswordHash` rejects once with an `Error`; confirm                                                                                                                                                                                                | `confirm` rejects with that same error; Ada's old password still logs in                                                                                                                                             |
| clear fails   | Ada asks; store's `clearLoginFailures` rejects once with an `Error`; confirm; then confirm again with the same token                                                                                                                                                     | first `confirm` rejects with that same error, zero sends, old password still logs in; the retry gives `ok` and exactly one send                                                                                      |
| lookup fails  | Ada asks; store's `findUserById` rejects once with an `Error`; confirm; then confirm again with the same token                                                                                                                                                           | first `confirm` rejects with that same error (not `invalid_token`), zero sends, no `log`; the retry gives `ok` and exactly one send                                                                                  |
| commit fails  | Ada asks; `inOneStep` wrapped so that only its **first** call runs the real work inside the fake's `inOneStep` and then throws a `CommitFailed` `Error` (the fake's rollback path); later calls go straight to the fake; confirm; then confirm again with the same token | first `confirm` rejects with that same error, zero sends, no `log`, old password still logs in; the retry gives `{ ok: true, value: null }`, exactly one send attempt to Ada's address, and the new password logs in |

Kills: the email is sent before the step or before the expiry check. Kills: the email is sent in a `finally` or regardless of the step's result. Kills: a `try/catch` that also swallows the store's error (confirm resolves instead of rejecting, or `log` is called). Kills: the send placed before `setPasswordHash` inside the step. Kills: the used-token path starts an unawaited notice while returning `invalid_token` (an attempt is recorded). Kills: the notice is sent once `setPasswordHash` returns, before `clearLoginFailures` (clear-fails case sees a send). Kills: a rejected `findUserById` treated as `invalid_token`, or a lookup failure swallowed by the new catch. Kills: the recipient is captured inside the callback and the send runs from a `finally` once `inOneStep` settles, also when the commit rejects after all writes succeeded (commit-fails case sees a send). Kills: the token is marked "notified" (for deduplication) when the callback finishes, before the commit succeeds, so the successful retry sends nothing (commit-fails retry sees zero attempts).

### PRESET-11: A failed "password changed" email does not undo the reset (module)

Ada asks for a reset with the normal fake mailer; then the mailer's `send` is replaced by one that records each call and rejects every call. In every case below exactly one send attempt is recorded after the reset link was obtained. Case A: rejects with an `Error` whose `name` is `"MailRejected"` and whose message is `"554 refused ada@example.com"`. `confirm(<token>, "a brand new password")` gives `{ ok: true, value: null }`; logging in with `"a brand new password"` gives `ok`, with the old password `invalid_credentials`; `log` was called exactly once, with exactly `"A password changed email failed: MailRejected"`. Case B (Error modes row, same requirement): `send` rejects with the string `"ada@example.com refused"` (not an `Error`); `confirm` gives `ok`, the new password logs in, and `log` was called exactly once with exactly `"A password changed email failed: unknown error"`. Case C: `send` rejects with an `Error` whose `name` is `"SmtpTimeout"` and whose message is `"timed out sending to ada@example.com"`; `confirm` gives `ok`, the new password logs in, one send attempt, and `log` was called exactly once with exactly `"A password changed email failed: SmtpTimeout"`.

Held send (pins the awaited-send ruling, and owns the "detached, unhandled send" mutant): the store's `inOneStep` is wrapped as in PRESET-9's commit gate (without the gate): a flag `stepEnded` is set right after the fake's `inOneStep` resolves. The fake store applies writes in place, so a login alone cannot show the step has committed; `stepEnded` is the commit signal. The replacement `send` records its call together with the value of `stepEnded` at that moment, and returns a promise the test holds. The test awaits the recorded call; `stepEnded` was already `true` when `send` was called; while the send is held, `"a brand new password"` already logs in, the old password gives `invalid_credentials`, `confirm` has not resolved (checked after a few macrotask turns) and `log` has not been called. The test then rejects the held send with the case A error; `confirm` resolves `{ ok: true, value: null }` and `log` holds exactly `["A password changed email failed: MailRejected"]`.

Kills: `MailRejected` hard-coded for every `Error` (case C logs the wrong name). Kills: the send started detached with its own rejection handler, so `confirm` resolves while the send is held. Kills: the send started before the step commits, so the new password does not log in while the send is held. Kills: the send awaited inside the step's callback with its own `try/catch` (send recorded while `stepEnded` is still `false`; in Postgres the new password would stay invisible while SMTP is pending). Kills: the send started without `await` and without a catch (detached, unhandled rejection): `confirm` resolves while the send is held, and the refusal is not logged.

Kills: the mailer error is passed on (confirm rejects). Kills: the send runs inside the step without a catch, so the step rolls back and the old password still works. Kills: the log message includes `error.message` or the recipient. Kills: `String(error)` or `error.constructor.name` used for the name (`"Error"` instead of `"MailRejected"`). Kills: a non-`Error` throw logged as its own text, or not caught at all. Kills: `log` called twice (once per retry or once per catch layer). Kills: the send retried after a failure, logging only the last rejection (two attempts recorded).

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
| `tests/e2e/src/password-reset.spec.ts`         | modify            | RESET-6 test (success path over real SMTP)                                                                                     |
| `apps/api/src/app-password-reset.test.ts`      | modify            | RESET-6 over HTTP with a held, then refused, fake mailer: 204 only after refusal, new password works                           |
| `specs/product/password-reset.md`              | modified (landed) | RESET-6 `[draft]`; "out of scope" line about this email removed                                                                |
| `specs/modules/password-reset.md`              | modified (landed) | PRESET-9 to 11 `[draft]`, `confirm` row, Error modes, `log`                                                                    |

## Tasks

### Task 1: RESET-6 end to end, red first (tracer bullet)

- **Files:** test `tests/e2e/src/password-reset.spec.ts`. No production change in this task (`server.ts` wiring already landed).
- **Order:** write RESET-6 before `confirm` changes and run it: it must fail (no new email after the 204). It turns green at the end of Task 2; rerun it then.
- **Requirements:** RESET-6.
- **Interfaces:** Consumes `emailsTo(request, address)` from `tests/e2e/src/mail.ts` and the spec file's own helpers (`registerVerified`, `resetToken`, `confirmReset`, `waitForResetEmails`, `errorCode`).
- **Proves:** as in the RESET-6 section. "The mail catcher is emptied" is done by a baseline: every test uses a fresh address, and the list of all emails to it once the reset email has arrived is the baseline; nothing is deleted from Mailpit. "No further email arrives" is proved by `settle` plus a 2-second window in which every sample of the count of all emails to Ada equals baseline + 1.
- **Kills:** the Kills lines of RESET-6.

### Task 2: The "password changed" email in `confirm`

- **Files:** modify `apps/api/src/password-reset.ts`; test `apps/api/src/password-reset.test.ts`.
- **Requirements:** PRESET-9, PRESET-10, PRESET-11; turns RESET-6 (Task 1) green.
- **Interfaces:**
  - Consumes: `AccountStore.inOneStep`, `findUserById`, `setPasswordHash`, `clearLoginFailures`; `Mailer.send({ to, subject, text }): Promise<void>`; `fakeAccountStore`, `fakeMailer`, `testPasswords`, `createAccounts` (existing).
  - Produces: `PasswordResetDeps` with `log: (message: string) => void` (already landed). `createPasswordReset` and `PasswordReset` keep their signatures.
- **Proves:** as in the PRESET-9 to 11 requirement sections above. Observations go through `confirm`'s result, `mailer.sent`, a recording `log` (an array of messages), logins through `createAccounts` over the same store, a recording wrapper around `send` that counts attempts, per-method rejecting wrappers over the fake store (`setPasswordHash`, `clearLoginFailures`, `findUserById` on the step), for the commit gate a wrapper around the fake store's `inOneStep` that resolves a step-ended signal and then awaits a test-held promise after the original resolves, for the commit-fails case a wrapper that runs the real work inside the fake's `inOneStep` and then throws, and for the held send a `send` that returns a test-held promise. Store wrappers follow `password-reset-one-step.test.ts`'s `setup`: spread the fake store and override one method; the fake's `inOneStep` passes `this` as the step, so overrides apply inside the step. To make the mailer reject, the test passes its own `Mailer` object (spread of `fakeMailer()` with `send` overridden after the reset request), since `fake-mailer.ts` is locked.
- **Kills:** the Kills lines of PRESET-9, PRESET-10, PRESET-11.
- **Approach:** `inOneStep` returns the user's stored email with the result (or `confirm` keeps it in a variable set inside the step); after the step resolves `ok`, `try { await mailer.send(...) } catch (error) { log(...) }`. The existing `InvalidToken` catch must not wrap the send.

## Review Focus

1. **A mailer that fails after the password is stored** (SMTP down, refusal): the user's new password must work and the response is still 204/`ok`. Covered by PRESET-11 cases A and C and the held send (a slow mailer does not hold the change).
2. **A thrown value that is not an `Error`** (a library rejecting with a string or object): must be caught and logged as `"unknown error"`, never crash confirm or leak the value. Covered by PRESET-11 case B.
3. **The error message naming the recipient** (SMTP refusals often do): must not reach the log. Covered by PRESET-11 case A (message holds `ada@example.com`; exact log string).
4. **A reset that is refused or that fails to write** (bad, expired, or used token; database error): no "password changed" email, and the database error is still passed on, not swallowed by the new `try/catch`. Covered by PRESET-10 (including a commit that fails after the work) and RESET-6's second confirm.
5. **The existing reset flow keeps working**: the reset email, one-use links and the one-step rollback. Covered by the existing PRESET-1 to PRESET-8, RESET-1 to RESET-5 and the one-step tests, which must stay green unchanged except the `log` line in setup.

## Rulings

- Ruling (what): `confirm` awaits the "password changed" send before returning, inside its own `try/catch` — the issue says the email must not hold or undo the _change_, not the response; awaiting keeps `log` calls and Mailpit counts deterministic for tests, and matches how `request` awaits its send — if wrong, a slow SMTP server delays the 204 by its timeout; moving to fire-and-forget later is a small change.
- Ruling (what): "the mail catcher is then emptied" in RESET-6 is done by counting emails to a fresh per-test address, not by deleting Mailpit messages — deleting would race other E2E tests that run in parallel against the same Mailpit — if wrong, nothing observable differs for the requirement.
- Ruling (what): "no further email arrives" is proved by `settle` (another account's reset email arriving) plus a 2-second window in which the count of all emails to Ada never moves — Mailpit cannot prove absence, so a bounded window is the best E2E evidence; the unit used-token case in PRESET-10 is the exact proof — if wrong, a send slower than 2 s slips past the E2E but still fails PRESET-10.
- Ruling (how): `log` is a required field of `PasswordResetDeps`, as the issue writes it; to keep `pnpm check` green at the plan commit, the planner added `log: () => undefined` to the two existing test setups and the `console.error` wiring in `server.ts` (one line the spec fixes) — if wrong, the implementer can move the wiring; no behaviour depends on where it was written.
- Ruling (how): the spec front matter `issue:` moves from 105 to 113 in both specs, matching how earlier spec issues were recorded — if wrong, the orchestrator's approval lookup points at the wrong issue and would flag it.
- Ruling (how): the extra checks beyond the spec examples (the `web.test`/`reset-password` text check, the commit gate, send-attempt counts, the unverified, used-token, clear-fails and lookup-fails cases, `log` never called on success or refusal, PRESET-11 case B with a non-`Error`, case C with another name, the held send, the commit-fails case, Grace's later request) live in the Proves lines, not in the spec text, because the spec text must match the issue word for word — if wrong, the spec under-describes the tests; the Error modes row already states case B's rule.
- Ruling (how): answers change-request finding 1 — the detached, unhandled send mutant belongs to PRESET-11's held send (module) and the in-process HTTP RESET-6 test, not the E2E test, which only sees successful SMTP; no controllable SMTP adapter is added to E2E — if wrong, a server-only wiring that bypasses `confirm`'s await is missed, but `server.ts` passes the same `Mailer` the route uses.
- Ruling (how): answers change-request findings 2 to 4 — PRESET-9 clears the mailer and attempt count only after Grace's request; PRESET-10's commit fails on the first call only and the retry must send once; PRESET-11's held send checks a commit signal (`stepEnded`) at send time, since the fake store does not isolate pending writes — if wrong, nothing in the specs changes; only Proves and Kills lines moved.
- Ruling (what): the product spec's "Out of scope" line about this email is removed and the Open questions line annotated, since #113 now delivers it — if wrong, a stale line contradicts RESET-6.

## Critic

1. **Used-token replay, late duplicate in RESET-6** — fixed: PRESET-10 gains a used-token case asserting zero send attempts; RESET-6 now baselines all emails to Ada after the reset email arrives, drops the later reset-for-Ada marker, and holds the count at baseline + 1 over `settle` plus a 2 s window.
2. **Commit pending when the notice starts** — fixed: PRESET-9's "in step" flag is replaced by a commit gate held after `inOneStep` resolves; zero sends while closed, one after.
3. **Unverified users** — fixed: PRESET-9 runs for an unverified Ada too (the product spec says resets work for unverified users).
4. **`clearLoginFailures` failure** — fixed: PRESET-10 gains a clear-fails case: same rejection, zero sends, retry gives one send.
5. **`findUserById` failure** — fixed: PRESET-10 gains a lookup-fails case: same rejection (not `invalid_token`), zero sends, no `log`, retry works.
6. **Retries in PRESET-11** — fixed: send attempts are recorded; exactly one in each failure case.
7. **Tracer bullet order** — fixed: RESET-6 is now Task 1, written and run red before `confirm` changes; Task 2 turns it green.

Second critique (after implementation began; specs stay as approved, only Proves and Kills lines change):

1. **Commit rejects after the work** — fixed: PRESET-10 gains a commit-fails case (work runs, then the fake's rollback path throws): same error, zero sends, no `log`, old password works, retry sends once.
2. **Commit gate timed by turn count** — fixed: the `inOneStep` wrapper signals step-ended after the original resolves; the test awaits that signal before asserting zero sends and an unresolved `confirm`.
3. **Slow mailer** — fixed: PRESET-11 gains a held send: while it is held the new password logs in and `confirm` is pending; after rejection, `ok` and the exact log line.
4. **Most recent requester as recipient** — fixed: in PRESET-9 Grace asks for a reset after Ada; Ada's token still gives one email to Ada and none to Grace.
5. **Only one `Error` name** — fixed: PRESET-11 case C uses `SmtpTimeout` with the recipient in the message; exact log line, one attempt, reset works.

Change request (after review):

1. **Detached unhandled send assigned to RESET-6** — fixed: RESET-6's Kills line removed; the mutant is now killed by PRESET-11's held send (confirm still pending while held, refusal logged) and the HTTP RESET-6 test in `app-password-reset.test.ts`.
2. **Grace never asks for a reset** — fixed: PRESET-9 Proves says Ada's token is saved, Grace then asks, and only then are the mailer and attempt count cleared.
3. **Commit fails on every call** — fixed: the commit-fails case throws on the first call only; the retry must give `ok`, one send attempt, and the new password works; new Kills line for "notified" marked before commit.
4. **Held send cannot see the commit** — fixed: the held send records a `stepEnded` commit signal at send time and asserts it was `true`; new Kills line for a send awaited inside the step with a catch.
