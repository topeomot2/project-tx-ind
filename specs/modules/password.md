---
id: PWD
status: approved
contracts: []
---

# Password hashing

Where it lives: `apps/api/src/password.ts`

## Purpose

Turns a password into a string that is safe to store, and checks a
password against one. Knows nothing about users, HTTP or the database.

## Interface

Everything a caller must know to use this module. Tests use only this.

### Exports

| Export                 | Kind     | Summary                                                                    |
| ---------------------- | -------- | -------------------------------------------------------------------------- |
| `hashPassword`         | function | `hashPassword(password)`: `Promise<string>`, a salted hash                 |
| `verifyPassword`       | function | `verifyPassword(password, hash)`: `Promise<boolean>`; never throws         |
| `createPasswordHasher` | function | `createPasswordHasher(settings)`: a `PasswordHasher` hashing at `settings` |
| `productionSettings`   | const    | The scrypt setting production hashes with                                  |
| `PasswordHasher`       | type     | `{ hashPassword, verifyPassword }`, as above                               |
| `PasswordSettings`     | type     | `{ N, r, p }`: scrypt's cost settings                                      |

`hashPassword` and `verifyPassword` are the production hasher's:
`createPasswordHasher(productionSettings)`.

### Error modes

| Situation                                  | Result                           |
| ------------------------------------------ | -------------------------------- |
| `hash` is not a string `hashPassword` made | `verifyPassword` returns `false` |

### Configuration

- scrypt from `node:crypto`, no new dependency. `productionSettings` is
  `N = 2^15`, `r = 8`, `p = 3` (an OWASP-listed setting, about 32 MiB per
  hash), with a 16-byte random salt and a 32-byte key.
- Tests may hash at a much lower cost (`src/testing/test-passwords.ts`:
  `N = 2^10`, `r = 8`, `p = 1`) so they run fast; their passwords are fake.
  Production code always uses `productionSettings`.
- The hash string carries its own settings and salt, so the settings can
  change later and old hashes still verify. Its exact format is not part
  of the interface.
- Both functions normalize the password with Unicode NFKC before hashing,
  so passwords that look the same but are encoded differently match.

## Examples

### PWD-1: A password verifies against its own hash

- **Input:** `verifyPassword("correct horse battery", await hashPassword("correct horse battery"))`
- **Expected:** `true`

### PWD-2: A different password does not verify

- **Input:** `verifyPassword("correct horse batterY", await hashPassword("correct horse battery"))`
- **Expected:** `false`

### PWD-3: The hash does not hold the password, and is salted

- **Input:** `hashPassword("correct horse battery")`, called twice
- **Expected:** neither result contains `"correct horse battery"`, and the
  two results differ

### PWD-4: A malformed hash does not verify, and does not throw

- **Input:** `verifyPassword("correct horse battery", h)` for `h` of `""`,
  `"not a hash"` and `"scrypt$1$2$3$x$y"`
- **Expected:** `false` each time

### PWD-7: Passwords that differ only in Unicode encoding match

- **Input:** hash `"café au lait please"` written with `é` as one code
  point (U+00E9); verify it written as `e` + U+0301. Hash
  `"\uFB01rst password here"` (the `ﬁ` ligature); verify
  `"first password here"`
- **Expected:** `true` both times

### PWD-8: A hash made with another setting still verifies

- **Input:** `h = await createPasswordHasher({ N: 1024, r: 8, p: 1 }).hashPassword("correct horse battery")`;
  then `verifyPassword("correct horse battery", h)` and
  `verifyPassword("correct horse batterY", h)`
- **Expected:** `true`, then `false`
- **Why:** a hash carries its own settings, so tests can hash cheaply and
  a setting can change later without breaking stored hashes.

## Invariants

### PWD-5: Every password verifies against its own hash

For every string of 1 to 128 code points, `verifyPassword(p, await hashPassword(p))` is `true`.

### PWD-6: No other password verifies against a hash

For every two different strings `p` and `q` of 1 to 128 code points whose NFKC forms differ,
`verifyPassword(q, await hashPassword(p))` is `false`.

They hold for any setting, so their tests use the cheap test hasher, with
few generated inputs (for example `numRuns: 10`).

## Safeguards

- `verifyPassword` compares hashes in constant time
  (`crypto.timingSafeEqual`): timing tests are not deterministic.
- `productionSettings` stays at an OWASP-listed setting, and production
  code (`server.ts`) hashes only with it, never with the test hasher. A
  test that compares the constant would only repeat it, so review checks
  it by hand.

## Open questions

- None. scrypt from `node:crypto` agreed by Temitope on 2026-11-27.
