---
id: STORE
status: approved
issue: 105
contracts: []
---

# Postgres account store

Where it lives: `apps/api/src/account-store.ts`, `apps/api/src/migrations.ts`,
and the table definitions in `apps/api/migrations/`

## Purpose

Fills the `AccountStore` seam (see `specs/modules/accounts.md`) with a
Postgres `users` table, an `email_verifications` table, a
`login_failures` table and a `password_resets` table, and creates
them. Knows nothing about passwords,
tokens or HTTP: it stores the hash it is given.

## Interface

Everything a caller must know to use this module. Tests use only this.

### Exports

| Export                       | Kind     | Summary                                                                             |
| ---------------------------- | -------- | ----------------------------------------------------------------------------------- |
| `createPostgresAccountStore` | function | `createPostgresAccountStore(url)`: an `AccountStore` plus `migrate()` and `close()` |
| `migrationOrder`             | function | The `.sql` file names of a folder listing, in the order they run                    |

- `migrate()`: creates the tables if they are missing, and adds the
  `email_verified` column (default `false`) and the `about_me` column
  (text, default `''`) to an older `users` table. Safe to run
  more than once, and at every start.

`migrate()` runs each `.sql` file in `apps/api/migrations/`, in name order,
at every start. Each file is safe to run more than once
(`create table if not exists`, `add column if not exists`), so there is no
table of applied migrations. A new table or column is a new file with the
next number. `migrationOrder` is in `apps/api/src/migrations.ts`.

- `close()`: closes all connections.
- `insertVerification` also deletes that user's links that have already
  expired, so the `email_verifications` table does not only grow.
- Every `AccountStore` method behaves as `accounts.md` says.
- A new table `login_failures` (`email text not null`, `at timestamptz not null`, an index on `(email, at)`), added by `0005_login_failures.sql`. It has no foreign key: an email with no account has failures too.
- A new table `password_resets` (`token_hash text primary key`, `user_id uuid not null references users (id) on delete cascade`, `expires_at timestamptz not null`), added by `0006_password_resets.sql`.

### Error modes

| Situation                           | Result                            |
| ----------------------------------- | --------------------------------- |
| `insertUser` with an existing email | returns `"email_taken"`; no throw |
| Database not reachable              | the method throws                 |
| A method before `migrate()`         | the method throws                 |

### Configuration

- Connects lazily, on the first query. At most 5 connections; gives up
  connecting after 2 seconds (as `db.ts`).
- Opens its own connection pool, separate from `Db`.

## Examples

These are integration tests against a real Postgres started from
`compose.yaml`. Each test uses its own emails, so tests do not depend on
each other.

### STORE-1: Migrate can run twice

- **Input:** `migrate()`, then `migrate()` again
- **Expected:** neither throws

### STORE-2: A user that was inserted can be found by email and by id

- **Input:** `insertUser({ name: "Store Two", email: "store2@example.com", passwordHash: "h1" })`,
  then `findUserByEmail` and `findUserById` with its result
- **Expected:** both find
  `{ id, name: "Store Two", email: "store2@example.com", passwordHash: "h1", tokenVersion: 0, emailVerified: false }`,
  with a UUID `id` (`emailVerified` added 2026-11-28 with
  `email-verification.md`)

### STORE-3: Inserting an email twice says email_taken

- **Input:** insert `store3@example.com` twice
- **Expected:** the second returns `"email_taken"`

### STORE-4: Unknown users are not found

- **Input:** `findUserByEmail("nobody@example.com")`,
  `findUserById(<a new UUID>)`
- **Expected:** `undefined` each time

### STORE-5: A new password hash replaces the old one and bumps the token version

- **Input:** insert a user with `"h1"`, `setPasswordHash(id, "h2")`, then
  find it
- **Expected:** `setPasswordHash` and the find both give
  `passwordHash: "h2"` and `tokenVersion: 1`

### STORE-6: Ending sessions bumps the token version and keeps the hash

- **Input:** insert a user with `"h1"`, `endSessions(id)`, then find it
- **Expected:** `endSessions` and the find both give `passwordHash: "h1"`
  and `tokenVersion: 1`

### STORE-7: Marking the email verified shows on the user

- **Input:** insert a user, `markEmailVerified(id)`, then find it
- **Expected:** `emailVerified: true`, other fields unchanged

### STORE-8: A verification can be taken once

- **Input:** insert a user;
  `insertVerification({ userId: id, tokenHash: "t8", expiresAt: 2026-11-28T12:00:00.000Z })`;
  `takeVerification("t8")` twice; `takeVerification("unknown")`
- **Expected:** `{ userId: id, expiresAt: <that Date> }`; `undefined`;
  `undefined`

### STORE-9: The About Me given at insert can be found

- **Input:** insert `store9@example.com` with `aboutMe: "Nine"`, and
  `store9b@example.com` with no `aboutMe`; `findAboutMe` for each
- **Expected:** `"Nine"`; `""`

### STORE-10: setAboutMe replaces the About Me and nothing else

- **Input:** insert a user with `"h1"` and `aboutMe: "Before"`;
  `setAboutMe(id, "Ten")`; `findAboutMe(id)` and `findUserById(id)`
- **Expected:** `"Ten"`; the user with `passwordHash: "h1"` and
  `tokenVersion: 0`

### STORE-11: An unknown user has no About Me

- **Input:** `findAboutMe(<a new UUID>)`
- **Expected:** `undefined`

### STORE-12: Migration files run in name order

- **Input:** the names `0002_b.sql`, `README.md`, `0001_a.sql`, `0010_c.sql`
- **Expected:** `0001_a.sql`, `0002_b.sql`, `0010_c.sql`; names that do not end in `.sql` are left out

### STORE-13: Migrate on an empty database creates the tables as before

- **Input:** a database with no tables; `migrate()`
- **Expected:** a `users` table with columns `id`, `name`, `email`, `password_hash`, `token_version`, `email_verified`, `about_me`, and an `email_verifications` table with `token_hash`, `user_id`, `expires_at`; STORE-1 to STORE-11 still pass

### STORE-14: Migrate upgrades an older users table

- **Input:** a `users` table with only `id`, `name`, `email`, `password_hash`, `token_version`, holding one user; `migrate()`, then find that user
- **Expected:** the user has `emailVerified: false` and About Me `""`

### STORE-15: Storing a verification deletes the user's expired ones

- **Input:** users `a` and `b`; `insertVerification` for `a` with token hash `old` (expired an hour ago) and `live` (expires tomorrow), and for `b` with `b-old` (expired an hour ago); then `insertVerification({ userId: a, tokenHash: "new", expiresAt: <tomorrow> })`
- **Expected:** `takeVerification("old")` is `undefined`; `takeVerification("live")` and `takeVerification("new")` each give `a`'s user id; `takeVerification("b-old")` still gives `b`'s user id
- **Why:** only the user's own expired links go; a link that has not expired yet, and other users' links, stay.

### STORE-16: setName replaces the name and nothing else

- **Input:** insert two users, the first with `"h1"` and `aboutMe: "Sixteen"`; `setName(<first id>, "New Name")`; find both by id, and `findAboutMe(<first id>)`
- **Expected:** the first has `name: "New Name"` and the same `email`, `passwordHash: "h1"`, `tokenVersion: 0` and `emailVerified`; the second is unchanged; `"Sixteen"`

### STORE-17: A verification is stored only while the user has room

- **Input:** users `a` and `b`; `insertVerification` for `a` with `one` (expires tomorrow at 12:00) and `two` (expires tomorrow at 11:00), and for `b` with `b-one` (expires tomorrow at 12:00); then for `a`, each expiring tomorrow at 12:00: `insertVerificationWithin` with token hash `three`, `max: 1` and `expiresAfter` tomorrow at 11:00; then with `four`, `max: 2` and the same `expiresAfter`
- **Expected:** `false`, and `takeVerification("three")` is `undefined`; `true`, and `takeVerification("four")` gives `a`'s user id
- **Why:** `two` expires at exactly `expiresAfter`, so it does not count; `b`'s link does not count for `a`.

### STORE-18: Calls at the same time cannot pass the limit together

- **Input:** a user with no links; 10 calls of `insertVerificationWithin` at once, with different token hashes, `max: 4`, `expiresAt` tomorrow and `expiresAfter` now
- **Expected:** exactly 4 give `true`, and exactly those 4 token hashes can be taken

### STORE-19: Login failures are counted after a time, by email

- **Input:** `insertLoginFailure` for `a@example.com` at `12:00:00.000Z`, `12:10:00.000Z` and `12:20:00.000Z`, and for `b@example.com` at `12:20:00.000Z`; `countLoginFailures("a@example.com", 12:10:00.000Z)`, then with `12:09:59.999Z`, then `countLoginFailures("c@example.com", 12:00:00.000Z)`
- **Expected:** `1`; `2`; `0`
- **Why:** a failure at exactly `since` does not count.

### STORE-20: Clearing removes one email's failures only

- **Input:** two failures each for `a@example.com` and `b@example.com`; `clearLoginFailures("a@example.com")`; count both from long before
- **Expected:** `0` for `a@example.com`; `2` for `b@example.com`

### STORE-21: Migrate creates the login failures table

- **Input:** `migrate` on an empty database, and again on the database STORE-14 upgrades
- **Expected:** a `login_failures` table with columns `email` and `at` in both; STORE-19 and STORE-20 pass on each

### STORE-22: A reset link is taken once, with every other link of its user

- **Input:** users `a` and `b`; reset links `a1` and `a2` for `a`, `b1` for `b`; `takePasswordReset("a1")`, then `"a1"`, `"a2"`, `"b1"`
- **Expected:** `{ userId: a, expiresAt }` with the stored `expiresAt`; `undefined`; `undefined`; `{ userId: b, expiresAt }`

### STORE-23: Taking an unknown link changes nothing

- **Input:** a reset link `a1` for `a`; `takePasswordReset("unknown")`, then `takePasswordReset("a1")`
- **Expected:** `undefined`; `{ userId: a, expiresAt }`

### STORE-24: Migrate creates the password resets table

- **Input:** `migrate` on an empty database, and again on the database STORE-14 upgrades
- **Expected:** a `password_resets` table with columns `token_hash`, `user_id` and `expires_at` in both; STORE-22 and STORE-23 pass on each

## Safeguards

- No `create table`, `alter table` or `add column` is left in `apps/api/src/`: review checks it by hand, and the Owner review `database` rule now matches `apps/*/migrations/**` by path.

## Invariants

- None yet.

## Open questions

- None. `migrate()` with `create table if not exists`, run by `server.ts`
  at start, agreed by Temitope on 2026-11-27.
- None for issue #27. Following the plan's recommendation: keep idempotent
  files run at every start, as `migrate()` does today, rather than add a
  migration tool or a table of applied migrations.
- None for issue #55.
- None for issue #87.
- None for issue #100.
- None for issue #105.
