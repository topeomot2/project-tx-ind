# Hold back an email after 5 wrong passwords plan

**Issue:** #100 **Goal:** After 5 wrong passwords for one email within 15 minutes, `logIn` refuses that email with the usual `invalid_credentials`, even with the right password, until the oldest of those failures is 15 minutes old.
**Architecture:** A new `login_failures` table (migration `0005`) sits behind three new `AccountStore` methods: `insertLoginFailure`, `countLoginFailures` and `clearLoginFailures`. `createAccounts().logIn` counts the failures for the lowercased email in the 15 minutes before `now()`. With 5 or more it refuses before checking the password. Otherwise a wrong password or an unknown email stores one failure, and a right password clears them. `app.ts` already maps `invalid_credentials` to `401` and does not change.
**Specs:** `specs/product/users.md` (USER-20; "Out of scope" now keeps out only limits per caller or IP address; the issue's approved answers), `specs/modules/accounts.md` (ACC-25 to ACC-28, three `AccountStore` rows, the log in rules, an error-mode row, a safeguard note), `specs/modules/account-store.md` (STORE-19 to STORE-21, the `login_failures` table).

## Global constraints

- Production code changes only in `apps/api`. There is no web change and no contract change (`packages/contracts` is untouched). The E2E test for USER-20 goes in `tests/e2e/src/users.spec.ts`.
- Limit: 5 failures. Window: 15 minutes (900 000 ms). A failure counts while `at > now() - 15 min`, strictly later.
- A refused log in answers exactly like a wrong password: `{ ok: false, code: "invalid_credentials" }`. Over HTTP that is `401` with an identical `ApiError` body (USER-5).
- The limit is per email, lowercased, whether or not the email has an account. It is not per caller or IP address.
- Schema changes go only in `apps/api/migrations/*.sql`, and each one is idempotent (`if not exists`). There is no DDL in `apps/api/src/`.
- `login_failures` has no foreign key, and old rows are never deleted.
- The store never gets a password (ACC-11).
- Spec requirement text equals the approved issue word for word (`pnpm check:spec-matches-issue`). Behaviour the issue only states in prose is pinned through Proves lines, not new IDs.

## Requirements

### USER-20: Five wrong passwords hold an email back (product), tracer bullet

As in the spec. Ada and Grace are registered and verified. Ada logs in with a wrong password 5 times, then with her right password, using the upper-cased email for the last two. Then Grace logs in with her right password. All 6 answers for Ada are `401` with `ApiError` `code: "invalid_credentials"`, and the 6 bodies are deep-equal. Grace gets `200` and a body that parses as `Session`.

### ACC-25: Five wrong passwords refuse the right one (module)

Verified Ada. 5 wrong passwords, then her right password, all at `2026-12-21T12:00:00.000Z`. Each of the six gives `{ ok: false, code: "invalid_credentials" }`, and `verifyPassword` is called 5 times, not 6.

### ACC-26: A failure stops counting after 15 minutes (module)

Verified Ada. One wrong password at `12:00:00.000Z` and 4 at `12:05:00.000Z`. Her right password at `12:14:59.999Z` gives `invalid_credentials`, and at `12:15:00.000Z` gives `ok` with a `Session`.

### ACC-27: Failures count by email, for any case and for an email with no account (module)

Verified Ada and Grace. 5 wrong passwords as `ADA@Example.com`, and 5 log ins as `nobody@example.com`. Then, at the same `now()`, three log ins:

- Ada, with her right password: `invalid_credentials`.
- Grace, with her right password: `ok`.
- `nobody@example.com`: `invalid_credentials`, and the store holds 5 failures for it, not 6.

### ACC-28: A right password clears the failures (module)

Verified Ada: 4 wrong, right, 4 wrong, right, all at one `now()`. Both of her right passwords give `ok`. Unverified Grace, with the same sequence: both of hers give `email_not_verified`.

### STORE-19: Login failures are counted after a time, by email (integration)

Failures are stored for `a@example.com` at `12:00:00.000Z`, `12:10:00.000Z` and `12:20:00.000Z`, and for `b@example.com` at `12:20:00.000Z`. Then:

- `countLoginFailures("a@example.com", 12:10:00.000Z)` is `1`.
- With `12:09:59.999Z` it is `2`.
- `countLoginFailures("c@example.com", 12:00:00.000Z)` is `0`.

All three are JS numbers.

### STORE-20: Clearing removes one email's failures only (integration)

Two failures each are stored for `a@example.com` and `b@example.com`, then `clearLoginFailures("a@example.com")` runs. Counted from `1970-01-01T00:00:00.000Z`: `0` for a, `2` for b.

### STORE-21: Migrate creates the login failures table (integration)

`migrate()` runs on an empty database, and on the older database from STORE-14. On both, `information_schema.columns` lists `email` and `at` for `login_failures`, and the STORE-19 and STORE-20 scenarios give their expected values.

## Safeguards

- `0005_login_failures.sql` creates the table and an index on `(email, at)`, both with `if not exists`, and no foreign key. Review reads the file: no fast test can observe an index.
- Calls at the same time may pass the count together and get a few more than 5 tries. The issue accepts this, so there is no test.
- There is no `create table` or `create index` in `apps/api/src/` (existing STORE safeguard; Owner review `database` rule).
- A held-back log in skips the hash, so it answers faster than a wrong password. That reveals only the hold, which comes the same way for every email with or without an account (accounts.md safeguard).
- `login_failures` grows without a clean-up. The issue accepts this.

## Contracts

None (the issue says so). `AccountStore` is an internal TypeScript seam in `apps/api/src/accounts.ts`, not a Zod contract, and nothing new crosses HTTP. The seam methods were added in the judge's commit:

```ts
insertLoginFailure(email: string, at: Date): Promise<void>;
countLoginFailures(email: string, since: Date): Promise<number>;
clearLoginFailures(email: string): Promise<void>;
```

## File map

| File                                             | Change                    | Responsibility                                                                                                       |
| ------------------------------------------------ | ------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `apps/api/migrations/0005_login_failures.sql`    | create (Task 1)           | `login_failures (email text not null, at timestamptz not null)` plus an index on `(email, at)`, both `if not exists` |
| `apps/api/src/accounts.ts`                       | interface (judge), Task 2 | The seam's 3 methods (done). `logIn` applies the hold. Private constants: limit `5`, window `15 * 60 * 1000`         |
| `apps/api/src/account-store.ts`                  | stubs (judge), Task 1     | Postgres implementations of the 3 methods; they replace the `NotImplemented` stubs                                   |
| `apps/api/src/testing/fake-account-store.ts`     | done (judge)              | In-memory versions of the 3 methods. Each pushes its arguments to `received`. The count uses `getTime() >`           |
| `apps/api/src/account-store.integration.test.ts` | Task 1                    | STORE-19, STORE-20, STORE-21                                                                                         |
| `apps/api/src/accounts.test.ts`                  | Task 2                    | ACC-25 to ACC-28                                                                                                     |
| `tests/e2e/src/users.spec.ts`                    | Task 3                    | USER-20                                                                                                              |
| `specs/...` (3 files)                            | done (judge)              | The requirements, `[draft]`                                                                                          |

## Tasks

### Task 1: Store login failures in Postgres

- **Files:** create `apps/api/migrations/0005_login_failures.sql`. Modify `apps/api/src/account-store.ts`. Test in `apps/api/src/account-store.integration.test.ts`.
- **Requirements:** STORE-19, STORE-20, STORE-21. STORE-1 and STORE-13 stay green.
- **Interfaces:**
  - Consumes: `createPostgresAccountStore(url)`, and the test file's own `freshDatabase(name)` and `dropDatabase(name)`.
  - Produces: the three seam methods on `PostgresAccountStore`, with the signatures above.
- **Proves:**
  - STORE-19: `1`, `2`, `0`, compared with `toBe`.
    - Using `>=` in place of `>` gives `2, …` and fails.
    - A count that comes back as a string fails.
    - Leaving out the email filter counts b's row and gives `2` for the first count.
  - STORE-20: `0` for a and `2` for b. A delete without `where email =` gives `0` for b.
  - STORE-21: the `email` and `at` columns of `login_failures` exist after `migrate()` on the empty database and on the older one. The STORE-19 and STORE-20 values hold on each.
- **Approach:**
  - Count with `select count(*)::int as count … where email = ${email} and at > ${since}`, as `insertVerificationWithin` does.
  - STORE-19 and STORE-20 each run on their own `freshDatabase`. Write them as helpers that take a `PostgresAccountStore`, so STORE-21 can reuse them on its two databases.

### Task 2: logIn holds an email back

- **Files:** modify `apps/api/src/accounts.ts` (`logIn` only). Test in `apps/api/src/accounts.test.ts`.
- **Requirements:** ACC-25, ACC-26, ACC-27, ACC-28. ACC-3, ACC-4, ACC-11, ACC-12, ACC-13 and ACC-16 stay green.
- **Interfaces:**
  - Consumes: the three seam methods, `fakeAccountStore({ verifyOnInsert })` and `testPasswords`.
  - Produces: no new export. The signature of `Accounts.logIn` does not change.
- **Proves:**
  - ACC-25:
    - Six `invalid_credentials`.
    - A spy that wraps `testPasswords.verifyPassword` sees exactly 5 calls.
    - After the 6th call, `store.countLoginFailures("ada@example.com", <1970>)` is still `5`. This pins that a held-back log in stores nothing and clears nothing.
  - ACC-26:
    - At `12:14:59.999Z`: `invalid_credentials`.
    - At `12:15:00.000Z`: `ok: true` with a `Session`.
    - The clock reads a mutable variable.
    - Using `>=` against the window start, or a window of 15 min + 1 ms, fails one of the two.
  - ACC-27:
    - Ada (logging in as `ada@example.com`): `invalid_credentials`.
    - Grace: `ok: true`.
    - nobody: `invalid_credentials`.
    - `store.countLoginFailures("nobody@example.com", <1970>)` is `5`.
  - ACC-28: Ada's two right passwords both give `ok`. Grace's two both give `{ ok: false, code: "email_not_verified" }`. If the clear were missing, or ran after the `emailVerified` check, Grace's second would give `invalid_credentials`.
- **Approach:** in this order:
  1. Lowercase the email.
  2. If the count since `now() - 15 min` is 5 or more, return `invalid_credentials`.
  3. Find the user and verify the password against the user's hash or the dummy hash (unchanged).
  4. On no user or no match, `insertLoginFailure(email, now())` and return `invalid_credentials`.
  5. Otherwise `clearLoginFailures(email)`, then the existing `emailVerified` check, then issue the session.

### Task 3: E2E for USER-20

- **Files:** modify `tests/e2e/src/users.spec.ts`.
- **Requirements:** USER-20, the tracer bullet. It goes green only when Tasks 1 and 2 work through `POST /sessions` against the migrated Postgres.
- **Interfaces:** consumes the existing `freshEmail()`, `register` and `logIn` helpers in that file.
- **Proves:**
  - Fresh Ada:
    - The 4 first wrong tries use her email as registered.
    - The 5th wrong try and the right try use it upper-cased.
    - Each of the 6 answers is `401` and parses as `ApiError` with `code: "invalid_credentials"`.
    - All 6 bodies are deep-equal to the first.
  - Fresh Grace, right password: `200`, and `SessionSchema.parse` succeeds.

## Review Focus

1. A right password while held back must be refused and must not clear the hold. Otherwise the owner, or a lucky guess, would end the limit. ACC-25 (verify count 5, store count 5 after).
2. A try while held back must not store a failure, or an attacker who keeps going would make the hold last forever. ACC-27 (5, not 6) and ACC-25 (count stays 5).
3. Mixed-case emails (`ADA@Example.com`) count as one email, for the count, the insert and the clear. ACC-27, USER-20.
4. An unverified email: wrong passwords count, and a right password clears and still answers `email_not_verified`. ACC-28.
5. Edges at exactly 15 minutes and exactly 5 failures: 4 failures still allow a log in, and a failure at exactly `since` does not count. ACC-28, ACC-26, STORE-19.

## Rulings

- Ruling (what): a held-back log in stores no failure and clears none. This is pinned by an extra observation in ACC-25's Proves (store count stays 5) and by the rules prose in accounts.md, not by a new ID. Why: the issue says "without checking the password" and "until the oldest of them is 15 minutes old", the narrower reading. A new requirement ID would fail `check:spec-matches-issue`. Cost if wrong: one assertion to drop.
- Ruling (how): STORE-19 and STORE-20 each run on their own `freshDatabase`, and STORE-21 reuses them as helpers. Why: `login_failures` is never cleaned, so the spec's literal `a@`/`b@`/`c@` emails would collide across tests and runs. Cost if wrong: a few seconds of setup.
- Ruling (how): USER-20 uses `freshEmail()` for Ada and Grace and upper-cases Ada's address for the last two tries. Why: rows persist and the E2E clock is real, so a rerun within 15 minutes would start held back. Cost if wrong: none to behaviour.
- Ruling (how): the limit and window are private constants in `accounts.ts`, not `AccountsDeps` options. Why: the issue fixes the values and adds no configuration. Cost if wrong: a later refactor.
- Ruling (how): `countLoginFailures` uses `count(*)::int` and `at > since`, and the fake uses `getTime() >`. Why: this matches `insertVerificationWithin` and STORE-19's Why line. Cost if wrong: an off-by-one, which STORE-19 and ACC-26 catch.
- Ruling (how): `clearLoginFailures` runs on every right password, before the `emailVerified` check, as the issue says. Cost if wrong: one extra delete per log in.
- Ruling (how): unknown emails still run the dummy-hash verify when not held back. Why: this keeps today's timing parity (accounts.md safeguard). Cost if wrong: timing could reveal which accounts exist.
- Ruling (how): the judge wrote the fake's three methods in full. Why: the fake is fill-only, and the interface change needs it to type-check. Precedent: the #87 spec commit. Cost if wrong: a change request to edit the fake.
- Ruling (what): `tests/e2e/src/users.spec.ts` changes, although the issue says "only `apps/api` changes". Why: I read that sentence as about production code, and USER-20 needs its E2E. Cost if wrong: the owner wants USER-20 checked another way.
- Ruling (what): no change to `app.ts` or the web app, and no lockout email. Why: the issue's approved answers. Cost if wrong: none found.
- Ruling (what): wrong passwords for an unverified email count like any other. Why: the issue counts any wrong password for the email. Cost if wrong: a different hold for unverified emails.
- Ruling (what): left out, per the issue: limits per caller or IP address, cleaning up old rows, and making the count and the store one atomic step.
- Ruling (how): the users.md "Out of scope" line becomes "Rate limiting for each caller or IP address", and the issue's approved answers go under Open questions.

## Divergences

- **ACC-29** (what). Plan A: a separate ACC-29, "a held-back log in stores nothing and clears nothing". Plan B: no such requirement; the no-insert half follows from ACC-27. Decision: keep the behaviour, without a new ID. It goes into ACC-25's Proves (store count still 5 after the refused right password) and the accounts.md rules. Why: the issue implies it, but a requirement not in the approved issue fails `check:spec-matches-issue`.
- **STORE-19/20 level** (how). Plan A: integration only, each on its own fresh database. Plan B: a store contract run on both the fake and Postgres. Decision: integration only, as Plan A has it. Why: every STORE example is a Postgres integration test, and the fake is exercised through the ACC tests.
- **Task split** (how). Plan A: 3 tasks, with E2E separate. Plan B: 2 tasks, with E2E inside the logIn task. Decision: 3 tasks. Why: a reviewer can reject the E2E alone, and the store, logIn and E2E each have their own test cycle.
- **Who edits the fake** (how). Plan A: the implementer, in Task 1. Plan B: Task 1 too, but flagged as a locked file. Decision: the judge writes it in this commit. Why: the fake is fill-only, the interface change needs it to compile, and the #87 precedent did the same.
- **USER-20 emails** (how). Plan A: `freshEmail()`. Plan B: the literal `ada@example.com`. Decision: `freshEmail()`. Why: rows persist across E2E runs.
- **Safeguards and Review Focus** (how). The two plans' lists are merged. Plan A's ordering is kept, and Plan B's no-password and no-clean-up safeguards are added.
