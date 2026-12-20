# Change name plan

**Issue:** #86 **Goal:** A logged-in user can change their name through `PUT /users/me/name` and the web page `/change-name`, by the same rules as registering.
**Architecture:** One new strict contract, `UpdateNameRequestSchema` (`{ name: NameSchema }`), crosses every seam. The api adds `AccountStore.setName` and `Accounts.updateName` (no `tokenVersion` bump) and serves them on `PUT /users/me/name`, copying `PUT /users/me/about`. The web adds `ApiClient.updateName`, `nameErrors` and a `ChangeNamePage` at `/change-name`, opened by a "Change name" button on "Edit personal details".
**Specs:** `specs/product/users.md` (USER-15..18; `UpdateNameRequest` in the header; "Changing the name after registering." leaves Out of scope), `specs/product/web.md` (WEB-24..27; pages list adds `/change-name`), `specs/modules/user-contracts.md` (UCON-19), `specs/modules/accounts.md` (`updateName`, `setName`, ACC-22..24), `specs/modules/account-store.md` (STORE-16), `specs/modules/web-client.md` (`updateName`, WCL-18, WCL-19), `specs/modules/web-forms.md` (`nameErrors`, WFORM-10), `specs/modules/api.md` and `specs/modules/web.md` (route lists only).

## Global constraints

- Name rules are `NameSchema`, unchanged: trim outer spaces, then 1 to 100 characters (JavaScript string length, as at registering).
- `UpdateNameRequest` is strict: any key besides `name` gives `400 validation_failed`.
- Updating the name never changes `tokenVersion`, `email`, `passwordHash`, `emailVerified` or the About Me. Every token keeps working.
- Field message: `"Enter a name of 1 to 100 characters."`, the existing `messages.name` in `apps/web/src/forms.ts`. Reuse it; do not copy the string.
- General alert: `somethingWentWrong` from `apps/web/src/pages/messages.ts` ("Something went wrong. Try again.").
- Document title of `/change-name`: `Change name · Project TX`, through the `pageNames` map in `App.tsx`.
- `/change-name` is not in the menu (`Menu.tsx` unchanged). ABOUT-10 stays true: `/personal-details` keeps one text box.
- No migration: `users.name` exists.
- The spec requirement set is exactly the issue's (`check:spec-matches-issue`); no extra IDs.

## Requirements

Exact wording is in the specs; these are the values tests must use.

### UCON-19: UpdateNameRequest holds only a valid name (module)

| Input                                       | Result                                  |
| ------------------------------------------- | --------------------------------------- |
| `{ name: "  Ada King  " }`                  | valid, `data` is `{ name: "Ada King" }` |
| `{ name: "" }`                              | invalid                                 |
| `{ name: "   " }`                           | invalid                                 |
| `{ name: "a".repeat(100) }`                 | valid                                   |
| `{ name: "a".repeat(101) }`                 | invalid                                 |
| `{}`                                        | invalid                                 |
| `{ name: "Eve", email: "eve@example.com" }` | invalid                                 |

Landed with the contract (`packages/contracts/src/users.test.ts`), green now.

### STORE-16: setName replaces the name and nothing else (integration)

Insert two users, the first with passwordHash `"h1"` and `aboutMe: "Sixteen"`. `setName(firstId, "New Name")`. `findUserById(firstId)` gives `name: "New Name"`, the same `email`, `passwordHash: "h1"`, `tokenVersion: 0` and the same `emailVerified`; `findUserById(secondId)` equals what was inserted; `findAboutMe(firstId)` is `"Sixteen"`.

### ACC-22: Update name replaces the name and keeps the session (module)

Register Ada with `aboutMe: "I write notes."` and log in. `updateName(token, { name: "Ada King" })` gives `{ ok: true, value: { id: <Ada's id>, email: <Ada's email>, name: "Ada King" } }`. Then `authenticate(token)` gives that same `User`; `aboutMe(token)` gives `ok` with `{ name: "Ada King", aboutMe: "I write notes." }`; `logIn` with her password gives `ok` with a `Session`.

### ACC-23: Update name changes only that user's name (module)

A and B log in; A calls `updateName` with `{ name: "New A" }`; `authenticate(B's token)` gives B's `User` with the name B registered with.

### ACC-24: Update name needs a valid token (module)

`updateName("not-a-jwt", …)` and `updateName` with a token after `now()` has passed its expiry each give `{ ok: false, code: "unauthenticated" }`, and the stored name is unchanged (read through the fake store's `findUserById`).

### USER-15: A logged-in user can change their name (product)

Ada logs in twice (`T1`, `T2`). `PUT /users/me/name` with `Bearer T1` and `{ "name": "  Ada King  " }` gives `200` and a `User` with the same `id` and `email` and `name: "Ada King"`. `GET /users/me` with `T1` and with `T2` each gives that `User`. `GET /users/me/about` gives `name: "Ada King"` and the About Me she had. `POST /sessions` with `correct horse battery` gives `200`.

### USER-16: The new name must follow the name rules (product)

With a valid token, `name` `""`, `"   "` and 101 characters each give `400` and `code: "validation_failed"`; then `GET /users/me` still gives `name: "Ada Lovelace"`; a `name` of 100 characters gives `200`.

### USER-17: Changing the name cannot change anything else (product)

`{ name: "Eve" }` plus `email: "eve@example.com"`, plus `password: "a whole new password"`, plus `aboutMe: "x"` each give `400 validation_failed`. Afterwards `GET /users/me` and `GET /users/me/about` show the old name, email and About Me, and `correct horse battery` logs in (`200`).

### USER-18: Changing the name needs a valid session (product)

A valid body with no `Authorization` header, with `Bearer not-a-jwt`, and with a JWT signed by another key each give `401` and `code: "unauthenticated"`.

### WEB-24: A logged-in visitor can change their name (product), tracer bullet

Ada on `/personal-details` presses the button "Change name": the URL is `/change-name`, heading "Change name", title `Change name · Project TX`, text box "Name" holding `Ada Lovelace`. She fills `Ada King`, presses "Save": URL `/personal-details`, which shows `Ada King`; `/about-me` shows `Ada King`; `/` shows "Welcome, Ada King", also after a reload.

### WEB-25: The change name form checks the name before sending (product)

On `/change-name`: three spaces + "Save", then 101 characters + "Save". Each time the URL stays `/change-name` and "Enter a name of 1 to 100 characters." is shown as the accessible description of "Name". No request URL starts with `<apiURL>/users/me/name`. `/personal-details` still shows `Ada Lovelace`.

### WEB-26: The change name page needs a session that still works (product)

A visitor who has not logged in opens `/change-name` and lands on `/login` with the heading "Log in". Ada logged in in browsers A and B, B on `/change-name`; "Log out" in A; in B fill `Ada King`, "Save": B lands on `/login` with the heading "Log in". After logging in again, the name is still `Ada Lovelace`.

### WEB-27: A failing api shows a general error on the change name page (product)

With `PUT /users/me/name` routed to `500`, Ada fills `Ada King` and presses "Save": the URL stays `/change-name` and the alert reads "Something went wrong. Try again.".

### WCL-18: Update name sends the body and the token (module)

`updateName("T", { name: "Ada King" })` against a fake answering `200` with a valid `User`, then `401` `unauthenticated`, then `400` `validation_failed`. Each call sends exactly one `PUT /api/users/me/name` with `content-type: application/json`, `authorization: Bearer T` and body `{"name":"Ada King"}`. Results: `{ ok: true, value: <that User> }`, `{ ok: false, code: "unauthenticated" }`, `{ ok: false, code: "validation_failed" }`.

### WCL-19: Unexpected answers throw for update name (property)

`updateName` rejects with an `Error` for every status 200–599 except `200`, `400` and `401`, and for a `200` whose body is not a `User` (`{}`, and a `User` with an extra key).

### WFORM-10: The change name form checks the name (module)

| Call                                    | Result                                             |
| --------------------------------------- | -------------------------------------------------- |
| `nameErrors({ name: "Ada King" })`      | `{}`                                               |
| `nameErrors({ name: "   " })`           | `{ name: "Enter a name of 1 to 100 characters." }` |
| `nameErrors({ name: "a".repeat(100) })` | `{}`                                               |
| `nameErrors({ name: "a".repeat(101) })` | `{ name: "Enter a name of 1 to 100 characters." }` |

## Safeguards

- **Saving the current name succeeds and changes nothing** (`200` / `ok` with the unchanged `User`). Reason: the issue's approved answer, but the approved spec fixes the requirement IDs (ACC-22..24); an extra ID would fail `check:spec-matches-issue`. The implementer builds no special case for it; review checks there is none (no "unchanged" short-circuit returning an error).
- **"Save" on `/change-name` is disabled while a request is in flight** (`busy`, as in `ChangePasswordPage`). Reason: a double submit is not reliably testable, and resending a name is harmless.
- **An api `validation_failed` on `/change-name` shows the alert "Check the fields and try again." and stays on the page**, as the About Me form does. Reason: the form and the api share one schema, so a real browser cannot reach this path.
- **`PUT /users/me/name` reads its body through the existing `parseBody`**, so a missing, non-JSON or `name: null` body gives `400 validation_failed`. Reason: shared behaviour existing route tests pin; a copy would drift.
- **Postgres `setName` updates only the `name` column** (`update users set name = … where id = …`). Reason: STORE-16 pins what is observable; this keeps `token_version` safe from later edits.
- **Pages that show the name load it from the api on every view; no client-side user cache.** Reason: this is what keeps WEB-24 true across pages and reloads.

## Contracts

`packages/contracts/src/users.ts` (landed), re-exported from `packages/contracts/src/index.ts`:

```ts
/**
 * Body of PUT /users/me/name. Strict, so an email, password or About Me in
 * it makes it invalid: they cannot be changed this way.
 */
export const UpdateNameRequestSchema = z.strictObject({ name: NameSchema });

export type UpdateNameRequest = z.infer<typeof UpdateNameRequestSchema>;
```

## File map

| File                                             | Change             | Responsibility                                               |
| ------------------------------------------------ | ------------------ | ------------------------------------------------------------ |
| `packages/contracts/src/users.ts`, `index.ts`    | landed             | `UpdateNameRequestSchema` and its type                       |
| `packages/contracts/src/users.test.ts`           | landed             | UCON-19                                                      |
| `apps/api/src/accounts.ts`                       | stub landed → fill | `AccountStore.setName`, `Accounts.updateName`                |
| `apps/api/src/account-store.ts`                  | stub landed → fill | Postgres `setName`                                           |
| `apps/api/src/testing/fake-account-store.ts`     | stub landed → fill | in-memory `setName`                                          |
| `apps/api/src/account-store.integration.test.ts` | add tests          | STORE-16                                                     |
| `apps/api/src/accounts.test.ts`                  | add tests          | ACC-22..24                                                   |
| `apps/api/src/app.ts`                            | modify             | route `PUT /users/me/name`                                   |
| `apps/api/src/app.test.ts`                       | landed             | `updateName` in `unusedAccounts`                             |
| `tests/e2e/src/users.spec.ts`                    | add tests          | USER-15..18                                                  |
| `apps/web/src/client.ts`                         | stub landed → fill | `ApiClient.updateName`                                       |
| `apps/web/src/client.test.ts`                    | add tests          | WCL-18                                                       |
| `apps/web/src/client.property.test.ts`           | add tests          | WCL-19 (`updateName` already excluded from WCL-9's `Method`) |
| `apps/web/src/forms.ts`                          | stub landed → fill | `nameErrors`                                                 |
| `apps/web/src/forms.test.ts`                     | add tests          | WFORM-10                                                     |
| `apps/web/src/pages/ChangeNamePage.tsx`          | stub landed → fill | the `/change-name` page                                      |
| `apps/web/src/pages/PersonalDetailsPage.tsx`     | modify             | the "Change name" button                                     |
| `apps/web/src/App.tsx`                           | modify             | route and `pageNames` entry                                  |
| `tests/e2e/src/web.spec.ts`                      | add tests          | WEB-24..27                                                   |

## Tasks

### Task 1: AccountStore.setName

- **Files:** modify `apps/api/src/account-store.ts`, `apps/api/src/testing/fake-account-store.ts` (replace the stubs); test in `apps/api/src/account-store.integration.test.ts`.
- **Requirements:** STORE-16.
- **Produces:** `AccountStore.setName(userId: string, name: string): Promise<void>` ("Replaces the name; changes nothing else, tokenVersion included."), in both stores. The fake records `userId, name` in `received` and rejects for an unknown user, as `setAboutMe` does.
- **Proves:** STORE-16 as above. `tokenVersion: 0` on the first user catches a copy of `setPasswordHash`; the second user's full record catches a missing `where`.

### Task 2: Accounts.updateName

- **Files:** modify `apps/api/src/accounts.ts` (replace the stub); test in `apps/api/src/accounts.test.ts` with the fake store.
- **Requirements:** ACC-22, ACC-23, ACC-24.
- **Consumes:** `AccountStore.setName`; private `userOf`, `toUser`.
- **Produces:** `Accounts.updateName(token: string, request: UpdateNameRequest): Promise<Result<User, "unauthenticated">>`.
- **Proves:** ACC-22: result, `authenticate` and `aboutMe` all show `"Ada King"`; the same token still authenticates (catches a version bump); log in still `ok`. ACC-23: B's name unchanged (catches the wrong id). ACC-24: both bad tokens give `unauthenticated` and the store's name is unchanged (catches a write before the auth check).
- **Approach:** `userOf(token)` → `store.setName(user.id, name)` → `toUser({ ...user, name })`; no read back, no `endSessions`.

### Task 3: PUT /users/me/name

- **Files:** modify `apps/api/src/app.ts`; test in `tests/e2e/src/users.spec.ts`.
- **Requirements:** USER-15, USER-16, USER-17, USER-18.
- **Consumes:** `Accounts.updateName`, `UpdateNameRequestSchema`, existing `bearerToken`, `parseBody`, `unauthenticated`.
- **Produces:** route `PUT /users/me/name`: no bearer token → `401 unauthenticated`; body invalid → `400` with `parseBody`'s error; `updateName` not ok → `401 unauthenticated`; else `200` with the `User`. Same order as `PUT /users/me/about`.
- **Proves:** as in the requirements. USER-15's trimmed name in the response proves the contract is applied; `T2` working proves no bump; USER-16/17 read back with `GET /users/me` (and `/users/me/about` for 17) after the 400s.

### Task 4: ApiClient.updateName

- **Files:** modify `apps/web/src/client.ts` (replace the stub); tests in `apps/web/src/client.test.ts` and `apps/web/src/client.property.test.ts`.
- **Requirements:** WCL-18, WCL-19.
- **Consumes:** `UpdateNameRequest`, `UserSchema`, private `send`, `read`, `unexpected`.
- **Produces:** `ApiClient.updateName(token: string, request: UpdateNameRequest): Promise<Result<User, "unauthenticated" | "validation_failed">>`: `200` → `read(response, UserSchema)`; `401` → `unauthenticated`; `400` → `validation_failed`; other → throw `unexpected("PUT", "/users/me/name", response)`.
- **Proves:** WCL-18 method, URL, the three headers and body, and the three results (swapping 400/401 fails). WCL-19: fast-check over statuses outside {200, 400, 401} rejects with exactly one request sent; `200` with `{}` and with a `User` plus `passwordHash` rejects.

### Task 5: nameErrors

- **Files:** modify `apps/web/src/forms.ts` (replace the stub); test in `apps/web/src/forms.test.ts`.
- **Requirements:** WFORM-10.
- **Consumes:** `UpdateNameRequestSchema`, `messages.name`.
- **Produces:** `nameErrors(values: { name: string }): { name?: string }` (may become a `function` declaration).
- **Proves:** the WFORM-10 table; valid input gives `{}` with no `name` key.

### Task 6: The change name page

- **Files:** fill `apps/web/src/pages/ChangeNamePage.tsx`; modify `apps/web/src/pages/PersonalDetailsPage.tsx`, `apps/web/src/App.tsx`; test in `tests/e2e/src/web.spec.ts`.
- **Requirements:** WEB-24 (tracer bullet: make it work end to end first), WEB-25, WEB-26, WEB-27.
- **Consumes:** `ApiClient.me`, `ApiClient.updateName`, `nameErrors`, `useSignedInData`, `navigate`, `somethingWentWrong`, `SessionStore`.
- **Produces:**
  - `ChangeNamePage({ client, session }: { client: ApiClient; session: SessionStore })`: loads the current name with `useSignedInData` over `client.me` (no session or `401` → `/login`). Renders `<h1>Change name</h1>` and a `noValidate` form: input id `name`, label "Name", `autoComplete="name"`, error `<p id="name-error">` tied by `aria-describedby`; submit button "Save", disabled while busy. Submit: `nameErrors`; stop on an error. Else `updateName`: `ok` → `navigate("/personal-details")`; `unauthenticated` → `session.clear()`, `navigate("/login", { replace: true })`; `validation_failed` → alert "Check the fields and try again."; throw → alert `somethingWentWrong`.
  - `PersonalDetailsPage`: `<button type="button">Change name</button>` outside the About Me form, calling `navigate("/change-name")`.
  - `App.tsx`: `pageNames["/change-name"] = "Change name"` and the branch `path === "/change-name"` → `<ChangeNamePage client={client} session={session} />`.
- **Proves:** as in WEB-24..27. WEB-24 queries role `button` "Change name", checks the title and `getByLabel("Name")` value, then the three pages and a `page.reload()` on `/`. WEB-25 records requests and asserts none to `/users/me/name`. WEB-27 routes only the PUT to `500`.

## Review Focus

1. **Outer spaces**: `"  Ada King  "` is stored and shown as `"Ada King"`. Covered by USER-15, UCON-19.
2. **A valid token slipping in an email, password or About Me**: refused whole, nothing changes. Covered by USER-17, UCON-19.
3. **The same user's other tokens after a rename**: keep working and see the new name. Covered by USER-15 (`T2`), ACC-22, STORE-16 (`tokenVersion: 0`).
4. **The new name shows everywhere, also after a reload**: welcome, About Me, personal details. Covered by WEB-24 and the no-cache safeguard.
5. **Saving the current name unchanged**: succeeds, nothing changes. Covered by a safeguard (the approved ID set has no room for a requirement).

## Rulings

- Ruling (how): "Change name" on `/personal-details` is a `<button type="button">` calling `navigate`, not a link — the issue says "press the button" — a link fails WEB-24's role query; a one-line swap.
- Ruling (how): `setName` returns `Promise<void>`; `updateName` returns `toUser({ ...user, name })` — matches `setAboutMe`, saves a read — a concurrent rename could return a stale name; harmless.
- Ruling (how): route order no token → 401, bad body → 400, bad token → 401 — matches `PUT /users/me/about` and `/password`; USER-18 always sends a valid body — a bad token with a bad body gives 400, which the issue does not pin.
- Ruling (what): after a save the page pushes `/personal-details` (not replace) and shows no status message — narrowest reading of WEB-24, as the About Me form does — Back behaves differently; one element to add.
- Ruling (what): an api `validation_failed` on `/change-name` shows "Check the fields and try again." and stays — matches the About Me form; the issue is silent — the text of one alert.
- Ruling (what): name length keeps `NameSchema`'s JavaScript-string counting, not code points — "by the same rules" as registering; changing it changes registering too — emoji-heavy names near 100 are refused slightly early, as at registering.
- Ruling (how): `ChangeNamePage` loads the name with `client.me` via `useSignedInData` — `me` has the name and reuses the `/login` redirect WEB-26 needs — none observable.
- Ruling (how): `nameErrors` reuses `messages.name` — the issue says "the register form's" message — none.
- Ruling (how): `updateName` is excluded from WCL-9's `Method` union now, and WCL-19 is its own property test — follows WCL-15/WCL-17 — the alternative is rows in the WCL-9 records.
- Ruling (what): the issue's "same name changes nothing" answer is a safeguard, not a new ACC-25 — the spec must hold exactly the issue's IDs (`check:spec-matches-issue`) — one behaviour without its own test; review checks it by hand.
- Ruling (how): STORE-16 is an integration test against real Postgres, as every STORE requirement is — the spec says so and the integration file exists — none.
- Ruling (how): the stubs for `nameErrors` and `ChangeNamePage` are typed `const` arrows so lint passes with unused parameters; the implementer may turn them into `function` declarations with the same signature — none.
- Ruling (how): the UCON-19 contract test lands named with its ID while the heading is still `[draft]`, so `pnpm check:spec-ids` reports it until the orchestrator records the approval; every implementer test for a draft ID is in the same state — the contract test is locked for the implementer, so it must land now — `check:spec-ids` is red until approval is recorded.
- Ruling (how): six tasks in bottom-up order (store, accounts, route, client, forms, page), WEB-24 the tracer bullet of the last — each layer has its own test cycle and can be rejected alone — none.

## Divergences

- **(how) Task split.** A: seven tasks (contract, store, accounts, route, client, forms, page). B: four (contract+store, accounts+route, client+forms, page). Decision: A's split, minus the contract task (landed now). Why: each layer has its own test cycle and a reviewer can reject one without its neighbour.
- **(how) STORE-16 level.** A: integration against Postgres. B: fake store, real db only if one is already tested. Decision: integration. Why: `account-store.md` says its examples are integration tests and `account-store.integration.test.ts` exists.
- **(what) Saving the current name.** A: new requirement ACC-25. B: safeguard. Decision: safeguard. Why: the issue fixes ACC-22..24 and `check:spec-matches-issue` requires the spec to say exactly what the issue approved; an extra ID would fail it. Both readings agree on the behaviour.
- **(what) Route order on no token.** A: logged as `how`. B: logged as `what`. Decision: same behaviour (no token → 401 before the body), logged as `how`: it is not observable in any requirement and matches the repo.
- **(how) Push vs replace after save.** A: navigate to `/personal-details`, no message. B: history push. Decision: push, no message — the two agree; logged as one `what` ruling.
- **(how) WCL-9 `Method` union.** A: judge adds `updateName` to the `Exclude`. B: "update any fake ApiClient so types compile". Decision: A, done in the stub commit.
- **(what) `name: null` in UCON-19.** B's Review Focus proposed a UCON-19 line for `{ name: null }`. Decision: not added; the spec's UCON-19 is fixed by the issue. Covered by the `parseBody` safeguard.
- **(how) Review Focus.** Merged; A's spaces, extra keys, other tokens and reload items kept; B's same-name item kept as item 5; B's "logged-out token" is WEB-26 and ACC-24; B's "server 400 on the page" is a safeguard.
