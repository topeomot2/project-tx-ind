# Limit verification links per account per hour plan

**Issue:** #87 **Goal:** An account gets at most 5 verification links within an hour, the one sent on registering included; a refused resend still answers `202` with no body.
**Architecture:** `AccountStore` gets `insertVerificationWithin`, which counts the user's stored links whose `expiresAt` is later than `expiresAfter` and stores the new one in one atomic step (Postgres: a transaction holding a row lock on the user; fake: a synchronous count and set). `resend` in `verification.ts` calls it with `max: 5` and `expiresAfter = now() + 24h − 1h`, and mails only when it returns `true`. `sendLink`, the route, the contracts and the web app do not change.
**Specs:** `specs/product/email-verification.md` (VERIFY-7; "Limits on how often a link can be asked for." leaves Out of scope), `specs/modules/verification.md` (EVER-8..10, the limit paragraph, two safeguards), `specs/modules/accounts.md` (one `AccountStore` row, no IDs), `specs/modules/account-store.md` (STORE-17, STORE-18, one safeguard).

## Global constraints

- Only `apps/api` changes, plus its specs and the E2E test. No web change, no contract change, no migration, no new table or column.
- Limit: 5 links per user in the hour before `now()`. Link life stays 24 hours (`linkMilliseconds`). A link counts while `expiresAt > now() + 23h` (strict).
- A resend at the limit resolves without an error and sends nothing; the HTTP answer stays `202` with no body (VERIFY-6).
- The store receives only the token hash, never the token (EVER-6).
- No limit per caller or IP address, and none on registering.

## Requirements

### VERIFY-7: An account gets at most 5 links an hour (product), tracer bullet

Given user 1 registered a fresh email (first link sent) and has not verified, and user 2 registered another fresh email. When `POST /email-verifications/resend` is called 6 times one after the other for email 1, in changing case. Then all 6 answers are `202` with an empty body; exactly 5 emails reach email 1 in all, the registration email included; the token in the fifth (newest) email verifies (`204`); one resend for email 2 → `202`, and email 2 then has 2 emails.

### EVER-8: Resend sends at most 5 links within an hour (module)

Unverified Ada, clock fixed at `2026-11-27T12:00:00.000Z`: `sendLink(ada)`, then `resend("ada@example.com")` 6 times. Expected: 5 emails in all; every `resend` resolves; the token of each of the 5 emails is stored (each verifies, or its hash is takeable).

### EVER-9: A link stops counting after an hour (module)

5 links sent to unverified Ada at `2026-11-27T12:00:00.000Z`; `resend` at `2026-11-27T12:59:59.000Z` → no email; then at `2026-11-27T13:00:00.000Z` → one email.

### EVER-10: One user's links do not count for another (module)

5 links sent to unverified Ada; `resend("grace@example.com")` for unverified Grace at the same `now()` → one email, to Grace.

### STORE-17: A verification is stored only while the user has room (integration)

Users `a` and `b`. `insertVerification` for `a` with `one` (expires tomorrow 12:00) and `two` (tomorrow 11:00); for `b` with `b-one` (tomorrow 12:00). Then for `a`, each expiring tomorrow 12:00: `insertVerificationWithin` with `three`, `max: 1`, `expiresAfter` tomorrow 11:00 → `false`, and `takeVerification("three")` is `undefined`; then `four`, `max: 2`, same `expiresAfter` → `true`, and `takeVerification("four")` gives `a`'s user id. (`two` expires exactly at `expiresAfter`, so it does not count; `b-one` does not count for `a`.)

### STORE-18: Calls at the same time cannot pass the limit together (integration)

A user with no links; 10 calls of `insertVerificationWithin` launched at once, different token hashes, `max: 4`, `expiresAt` tomorrow, `expiresAfter` now. Exactly 4 resolve `true`; `takeVerification` gives the user id for exactly those 4 hashes and `undefined` for the other 6.

## Safeguards

- `resend` stores only through `insertVerificationWithin`, never by counting and then calling `insertVerification`. Reason: the fake is synchronous, so no unit test can show the race; STORE-18 proves only the store. (In `verification.md`.)
- `sendLink` stores through `insertVerification` and has no limit, so registering always sends its link. Reason: the issue pins EVER-8..10 as the only new IDs, and none of them can fail on a limited `sendLink`; review checks it. (In `verification.md`.)
- Postgres `insertVerificationWithin` deletes the user's expired links, as `insertVerification` does (STORE-15). Reason: no fast test can tell the cleanup ran on this path. (In `account-store.md`.)
- The fake's `insertVerificationWithin` pushes its argument to `received` and counts and stores with no `await` between. Reason: keeps EVER-6 meaningful on the new path and mirrors the Postgres guarantee in unit tests.

## Contracts

None. The method is on the api-internal `AccountStore` interface (already landed in `apps/api/src/accounts.ts`), not a shape that crosses a package seam:

```ts
insertVerificationWithin(verification: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  max: number;
  expiresAfter: Date;
}): Promise<boolean>;
```

## File map

| File                                             | Change                    | Responsibility                                               |
| ------------------------------------------------ | ------------------------- | ------------------------------------------------------------ |
| `apps/api/src/accounts.ts`                       | modified (landed)         | `AccountStore.insertVerificationWithin` with its doc comment |
| `apps/api/src/account-store.ts`                  | stub landed; Task 1 fills | Postgres: transaction, user row lock, cleanup, count, insert |
| `apps/api/src/testing/fake-account-store.ts`     | stub landed; Task 1 fills | In-memory version, same semantics                            |
| `apps/api/src/account-store.integration.test.ts` | Task 1                    | STORE-17, STORE-18                                           |
| `apps/api/src/verification.ts`                   | Task 2                    | `resend` enforces 5 an hour through the store                |
| `apps/api/src/verification.test.ts`              | Task 2                    | EVER-8..10                                                   |
| `tests/e2e/src/email-verification.spec.ts`       | Task 3                    | VERIFY-7                                                     |
| the four specs above                             | modified (landed)         | requirements, `[draft]`                                      |

## Tasks

### Task 1: Store links only while the user has room

- **Files:** modify `apps/api/src/account-store.ts`, `apps/api/src/testing/fake-account-store.ts` (replace the `NotImplemented` stubs); test `apps/api/src/account-store.integration.test.ts`.
- **Requirements:** STORE-17, STORE-18.
- **Interfaces:** Produces `AccountStore.insertVerificationWithin({ userId, tokenHash, expiresAt, max, expiresAfter }): Promise<boolean>` on `createPostgresAccountStore(url)` and `fakeAccountStore()`.
- **Proves:**
  - STORE-17: `max: 1` with one counting link → `false` and `three` not takeable; `max: 2` → `true` and `four` gives `a`'s id. Fails on `>=` instead of `>` (then `two` counts), on counting across users (`b-one`), on storing when returning `false`, and on a constant `true` or `false`.
  - STORE-18: exactly 4 of 10 concurrent calls `true`, and the takeable hashes are exactly those 4. Fails if counting and inserting are not one atomic step, or if `true` is returned without storing.
- **Approach:** `sql.begin(async (tx) => …)`: `select id from users where id = ${userId} for update`, delete the user's expired rows (`expires_at < now()`), count rows with `expires_at > ${expiresAfter}`, insert and return `true` if the count is below `max`, else `false`. The fake does the same over its `verifications` map synchronously.

### Task 2: Resend sends at most 5 links an hour

- **Files:** modify `apps/api/src/verification.ts`; test `apps/api/src/verification.test.ts`.
- **Requirements:** EVER-8, EVER-9, EVER-10 (EVER-1..7 stay green).
- **Interfaces:** Consumes `AccountStore.insertVerificationWithin` from Task 1. `Verification`, `VerificationDeps` and `createVerification` are unchanged.
- **Proves:**
  - EVER-8: 1 `sendLink` + 6 `resend`s at one instant → 5 emails, all resends resolve, all 5 emailed tokens stored. Fails if the limit is 4 or 6, if mail goes out when the store says `false`, if `resend` throws at the limit, or if `sendLink`'s link does not count.
  - EVER-9: at 12:59:59 → 0 new emails; at 13:00:00 → 1. Fails if the window is 24 h or 0, or the boundary is off by a second.
  - EVER-10: Grace gets 1 email after Ada's 5. Fails if the wrong `userId` is passed.
- **Approach:** constants `maxLinksPerHour = 5` and `windowMilliseconds = 60 * 60 * 1000`; `expiresAfter = new Date(now + linkMilliseconds − windowMilliseconds)`. One private helper makes the token, link and email so `sendLink` and `resend` differ only in which store call they make; mail only when the store call stored the link.

### Task 3: E2E: the sixth ask sends nothing

- **Files:** test `tests/e2e/src/email-verification.spec.ts`.
- **Requirements:** VERIFY-7 (tracer bullet: the implementer may write it first, red, and make it pass through Tasks 1 and 2).
- **Interfaces:** the existing register/resend/verify helpers in the spec file and `mail.ts` (`emailsTo`, `waitForEmails`, `newestToken`).
- **Proves:** 6 resends in changing case → each `202` with an empty body; after settling, email 1 has exactly 5 emails (not 6 or 7); the newest token verifies with `204`; one resend for email 2 → `202` and 2 emails. Fresh unique emails, so earlier runs do not count.

## Review Focus

1. **Many concurrent resends for one account (a script):** never more than 5 links stored or mailed. STORE-18 plus the `resend` safeguard.
2. **The same account asked for in changing case:** one shared budget of 5. VERIFY-7.
3. **The sixth ask within the hour:** `202`, no body, no error, no email; the web app still says "We sent a new link." VERIFY-7, EVER-8.
4. **Exactly one hour after the fifth link:** a link is sent at 13:00:00, not 13:00:01. EVER-9, STORE-17.
5. **Unknown or already verified email:** still `202`, nothing stored or sent, and no store call that could reveal anything. Existing EVER-5 and VERIFY-6 stay green.

## Rulings

- Ruling (how): a link counts while `expiresAt > now() + 23h`, strictly — the issue pins the boundary in EVER-9 and STORE-17 — an off-by-one-second boundary, which EVER-9 catches.
- Ruling (what): used links no longer count, because `takeVerification` deletes them — the issue counts stored links, and a user who used one is verified and gets no resends — negligible.
- Ruling (what): the slot is taken before the email is sent; if the mailer throws, the slot stays used and the error passes on as today, with no rollback — narrower reading, no compensation logic — a failing SMTP server can use up to 5 slots an hour.
- Ruling (what): `max <= 0` stores nothing and returns `false`; no requirement — falls out of "fewer than `max`" and the issue is silent — none today, `resend` only passes 5.
- Ruling (how): Postgres atomicity is a `sql.begin` transaction with `select … for update` on the user's `users` row, not an advisory lock or serializable isolation — uses an existing row, no retry loop, no migration — lock waits under heavy per-user concurrency, bounded by the pool of 5; STORE-18 catches a non-atomic version.
- Ruling (how): the fake store's method is filled in Task 1 with the Postgres semantics; this commit lands it as a `NotImplemented` stub because the interface change needs it to typecheck — the fake drifts from Postgres, which STORE-17/18 check only against Postgres.
- Ruling (how): `verification.md` also gets the `insertVerificationWithin` row in its "AccountStore gains" table and a reworded `resend` row, so the module spec reads whole — none.
- Ruling (what): left out: limits per caller or IP, limits on registering, and any signal that the limit was reached — the issue excludes them — separate issues.

## Divergences

- **EVER-11 (how).** Plan A added EVER-11 (`sendLink` called 6 times sends 6 emails, then `resend` sends none). Plan B kept "sendLink has no limit and its links count" as a safeguard. Decision: no EVER-11; the "links count" half is proven by EVER-8 and VERIFY-7, the "no limit" half is a safeguard in `verification.md`. Why: the issue names EVER-8 to EVER-10 as the new IDs, and the spec must say what the issue approved; an unapproved ID would stay `[draft]` and its test would fail `check:spec-ids`.
- **`max <= 0` (what).** Plan B ruled it stores nothing and returns `false`; Plan A was silent. Decision: kept as a ruling, no requirement — the narrower reading, and it follows from "fewer than `max`".
- **Used links (what).** Plan A ruled taken links stop counting; Plan B was silent. Kept: it follows from the issue counting stored links.
- **Safeguards (how).** A: `resend` only through the atomic method; cleanup of expired links; fake records `received`. B: `sendLink` unlimited; fake atomic; `resend` reveals nothing. Merged: all except "resend reveals nothing", which VERIFY-7 and EVER-8 already test.
- **Review Focus (how).** A had the mailer failing after the slot; B had unknown/verified emails. Merged top five; the mailer case stays a ruling.
- **verification.md AccountStore row (how).** A added the row to `verification.md`'s table; B changed only `accounts.md`. Added in both, so each spec reads whole.
