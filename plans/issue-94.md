# Refuse a null character in names and About Me plan

**Issue:** #94 **Goal:** A name or About Me that holds U+0000 gets
`400 validation_failed` instead of `500 internal_error`; every other
character stays allowed.
**Architecture:** The fix lives only in the contracts: `NameSchema` and
`AboutMeTextSchema` in `packages/contracts/src/users.ts` get a shared,
unexported `holdsNoNull` refinement. The api already parses `POST /users`,
`PUT /users/me/name` and `PUT /users/me/about` through
`RegisterRequestSchema`, `UpdateNameRequestSchema` and
`UpdateAboutMeRequestSchema`, so it refuses the character with no api code
change. Contracts are locked, so the judge's commit already holds the
contract change and its module and property tests; the implementer adds the
two E2E tests.
**Specs:** `specs/modules/user-contracts.md` (UCON-20 new, UCON-18 changed,
Name and About Me rules), `specs/product/users.md` (USER-19 new, the Name
answer), `specs/product/about-me.md` (ABOUT-15 new)

## Global constraints

- `<NUL>` is U+0000, `<SOH>` is U+0001. Tests build them with
  `String.fromCharCode(0)` / `"\u0000"`; never a raw U+0000 in a source file.
- Bad input gets status `400` and an `ApiError` with
  `code: "validation_failed"`.
- The character is refused, never removed.
- `PasswordSchema`, `EmailSchema`, `LogInRequestSchema`,
  `VerifyEmailRequestSchema` and the web app's messages do not change.
- No migration, no change to stored data.
- New and changed requirements in approved specs end in `[draft]`; the
  orchestrator records the approval.

## Requirements

### UCON-20: Name and About Me refuse a null character and no other control character (module) — landed by the judge

- `NameSchema`: `"A<NUL>da"` invalid; `"<NUL>"` invalid; `"Ada<NUL>"`
  invalid; `"A<SOH>da"` valid.
- `AboutMeTextSchema`: `"x<NUL>y"` invalid; `"<NUL>"` invalid; `"x<SOH>y"`
  valid; `"x\n\ty"` valid.

### UCON-18: Length and the null character alone decide whether an About Me is valid (property, changed) — landed by the judge

For every string, `AboutMeTextSchema` accepts it exactly when its trimmed
form has at most 1000 code points and holds no U+0000.

### USER-19: A name or About Me with a null character is refused (product, tracer bullet)

- Given the api is running and Ada is logged in with token `T`.
- When a fresh email `E` registers with the name `A<NUL>da`; `E` registers
  with the name `Ada` and `aboutMe: "x<NUL>y"`; `PUT /users/me/name` is sent
  with `T` and `{ name: "Ada<NUL>" }`.
- Then each gets `400` with `code: "validation_failed"`; registering `E`
  with the name `Ada` and no `aboutMe` then gets `201`; `GET /users/me` with
  `T` still gives the name `Ada Lovelace`.

### ABOUT-15: Changing the About Me refuses a null character (product)

- Given Ada is logged in with token `T` and her About Me is
  `I like engines.`
- When `PUT /users/me/about` is sent with `T` and `{ aboutMe: "x<NUL>y" }`.
- Then it gets `400` with `code: "validation_failed"`, and
  `GET /users/me/about` still gives `aboutMe: "I like engines."`.

## Safeguards

- **Rule:** `PasswordSchema`, `EmailSchema`, `LogInRequestSchema` and
  `VerifyEmailRequestSchema` are not edited. **Reason:** the issue keeps
  passwords able to hold U+0000 (only the hash is stored), and emails and
  tokens are already refused; UCON-9's property still covers passwords. The
  reviewer checks by diff.
- **Rule:** no file under `apps/api` or `apps/web` changes. **Reason:** the
  api gets the fix through the contracts, and the issue keeps the web
  messages. If an E2E test shows a `500`, the implementer raises a change
  request rather than patching around the contract.

## Contracts

`packages/contracts/src/users.ts` (landed in the judge's commit):

```ts
/** Postgres cannot store U+0000 in a text column. */
const holdsNoNull = (text: string): boolean =>
  !text.includes(String.fromCharCode(0));

export const NameSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine(holdsNoNull, {
    error: "A name cannot hold a null character.",
  });

export const AboutMeTextSchema = z
  .string()
  .trim()
  .refine((text) => codePoints(text) <= 1000, {
    error: "About me has at most 1000 characters.",
  })
  .refine(holdsNoNull, {
    error: "About me cannot hold a null character.",
  });
```

`holdsNoNull` is not exported; no new types; `index.ts` exports unchanged.

## File map

| File                                            | Change               | Responsibility                                              |
| ----------------------------------------------- | -------------------- | ----------------------------------------------------------- |
| `packages/contracts/src/users.ts`               | modified (judge)     | `holdsNoNull`, `NameSchema`, `AboutMeTextSchema`            |
| `packages/contracts/src/users.test.ts`          | modified (judge)     | UCON-20 examples                                            |
| `packages/contracts/src/users.property.test.ts` | modified (judge)     | UCON-18 property with weighted U+0000                       |
| `specs/modules/user-contracts.md`               | modified (judge)     | Name/About Me rules, UCON-20 `[draft]`, UCON-18 `[draft]`   |
| `specs/product/users.md`                        | modified (judge)     | USER-19 `[draft]`, `<NUL>` in the preamble, the Name answer |
| `specs/product/about-me.md`                     | modified (judge)     | ABOUT-15 `[draft]`, `<NUL>` in the preamble                 |
| `tests/e2e/src/users.spec.ts`                   | modify (implementer) | USER-19 test                                                |
| `tests/e2e/src/about-me.spec.ts`                | modify (implementer) | ABOUT-15 test                                               |

## Tasks

### Task 1: The api refuses U+0000 end to end

- **Files:** test `tests/e2e/src/users.spec.ts`,
  `tests/e2e/src/about-me.spec.ts`. No production file changes.
- **Requirements:** USER-19 (tracer bullet), ABOUT-15. (UCON-20 and UCON-18
  are already green from the judge's commit.)
- **Interfaces:** Consumes the contract schemas through the running api.
  Reuses each spec file's helpers (`freshEmail`, `register`, `tokenFor`,
  `putName`, `meUser`, `errorCode`, `readAboutMe`, …); a raw
  `request.post("/users", { data })` is fine where a helper does not take
  the name or `aboutMe`.
- **Proves:**
  - **USER-19.** Ada registered under her own fresh email and logged in
    with `T`; a second fresh email `E`:
    - `POST /users` with `E`, name `"A\u0000da"`, password
      `correct horse battery` → `400`, `validation_failed`
    - `POST /users` with `E`, name `"Ada"`, `aboutMe: "x\u0000y"` → `400`,
      `validation_failed`
    - `PUT /users/me/name` with `T` and `{ name: "Ada\u0000" }` → `400`,
      `validation_failed`
    - then `POST /users` with `E`, name `"Ada"`, no `aboutMe` → `201`
    - `GET /users/me` with `T` → name `"Ada Lovelace"`
  - **ABOUT-15.** Ada sets `aboutMe: "I like engines."` (`200`); then
    `PUT /users/me/about` with `{ aboutMe: "x\u0000y" }` → `400`,
    `validation_failed`; `GET /users/me/about` → `aboutMe: "I like engines."`
- **Note:** both requirements are `[draft]` until the orchestrator records
  the approval; `pnpm check:spec-ids` reports tests that name a draft ID
  before then.

## Review Focus

1. **Name with outer spaces around a null** (`"  Ada\u0000  "`): `400`, not
   trimmed into a valid name — trim keeps U+0000. Covered by UCON-20
   (`"Ada<NUL>"`) with the refinement running after `.trim()`.
2. **Valid name with a null in `aboutMe` at registration:** `400` and no
   account left behind; registering `E` later gets `201`. Covered by USER-19.
3. **Password holding U+0000:** still `201`; passwords are untouched.
   Covered by the safeguard and UCON-9.
4. **Tab, newline or U+0001 in a name or About Me:** still valid; only
   U+0000 is refused. Covered by UCON-20.
5. **A UCON-18 generator that never yields U+0000** would pass with the
   About Me check missing. Covered by UCON-18: the property weights nulls
   (checked: removing the About Me refinement fails UCON-18 and UCON-20).

## Rulings

1. **(how)** The judge lands the contract change with its UCON-20 and
   UCON-18 tests; the implementer has one task, the E2E tests. — Why:
   `packages/contracts/**` is hard-locked for the implementer, and the
   existing UCON-18 property would turn flaky against the new contract if
   left unchanged. — Cost if wrong: the reviewer re-reads contract tests the
   implementer did not write.
2. **(how)** No api or web code changes. — Why: `apps/api/src/app.ts` parses
   each affected body with the contract schemas. — Cost if wrong: an E2E
   test shows `500` and the implementer raises a change request.
3. **(what)** The web app gets no new message for U+0000. — Why: the
   issue's approved answer keeps the web messages. — Cost if wrong: a
   confusing message for a character nobody can type.
4. **(how)** Tests write the null as `"\u0000"` or `String.fromCharCode(0)`;
   specs keep `<NUL>`. — Why: a raw U+0000 in source is invisible and
   breaks tools. — Cost if wrong: none to behaviour.
5. **(what)** Left out: fixing any U+0000 already in stored data. — Why:
   the issue says none can exist, since Postgres refused it. — Cost if
   wrong: none.
6. **(how)** UCON-18 keeps its ID with the new text, marked `[draft]`. —
   Why: the issue says so; IDs stay stable. — Cost if wrong: a renumbering.
7. **(how)** E2E tests go in the existing `users.spec.ts` and
   `about-me.spec.ts`. — Why: they match the spec files. — Cost if wrong: a
   file move.
8. **(how)** The `<NUL>` legend goes in each spec's Requirements preamble
   (and in UCON-20 itself, with `<SOH>`). — Why: the issue defines it once
   for all its requirements. — Cost if wrong: none to behaviour.
9. **(how)** UCON-18 and UCON-20 stay `[draft]` in the spec although the
   judge's commit already has tests that name them, so `pnpm check:spec-ids`
   reports those two until the orchestrator records the approval. — Why: the
   skill leaves approval to the orchestrator, and the old UCON-18 property
   cannot stay unchanged against the new contract. — Cost if wrong: the
   spec-ids check stays red until the approval lands.

## Divergences

1. **(how) Who writes the UCON-20 / UCON-18 tests.** Plan A: implementer,
   Task 1. Plan B: implementer, Task 1. Decision: the judge, in the planning
   commit. Why: contracts are hard-locked and the skill has the judge land
   contracts with their tests; the old UCON-18 property would also be flaky
   against the new contract.
2. **(how) UCON-18 generator.** Plan A: weight U+0000 explicitly
   (`fc.oneof`), expected value from the generator. Plan B: "arbitrary
   includes U+0000". Decision: Plan A. Why: the binary generator almost
   never yields U+0000, so Plan B's property would not catch a missing check.
3. **(how) Safeguards.** Plan A: contracts other than Name/About Me stay
   unedited; no `apps/` change. Plan B: no web message change; no migration.
   Decision: Plan A's, with Plan B's two points kept as a constraint and a
   `what` ruling. Why: Plan A's are checkable by diff.
4. **(how) Approach for a `500` in E2E.** Plan A: change request. Plan B:
   fix the api's error mapping. Decision: Plan A. Why: the api already maps
   schema errors to `validation_failed`; a surprise there is a planning gap.
5. **(what) Extra UCON-20 cases.** Plan B adds `" x<NUL> "` and a null inside
   a longer string. Plan A keeps the issue's eight inputs. Decision: the
   issue's eight; outer spaces stay in Review Focus. Why: narrower reading;
   UCON-20's text is fixed by the issue, and `"Ada<NUL>"` plus UCON-18's
   outer spaces already cover trimming.
