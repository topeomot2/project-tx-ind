# Show the page name in the browser tab plan

**Issue:** #85 **Goal:** Every page of `apps/web` sets the document title to `<page name> · Project TX`, and the title follows client-side navigation without a reload.
**Architecture:** A pure function `pageTitle(path)` in a new `apps/web/src/title.ts` maps the path `App` already routes on to the title. `App` sets `document.title = pageTitle(path)` in an effect keyed on `path` from `usePath()`, so pushState, popstate (back button) and redirects (log out → `/login`) all update the title. No api or contract change.
**Specs:** `specs/product/web.md` (WEB-22, WEB-23 added `[draft]`, the issue's text verbatim); `specs/modules/web-title.md` (new, `WTITLE`, `status: draft`).

## Global constraints

- Only `apps/web` and `tests/e2e` change in code; no api change, no contract change (issue: "Contracts: None").
- Title format exactly `<name> · Project TX`: space, U+00B7 MIDDLE DOT, space.
- Names are the menu's names (`/` is `Home`, not "Welcome, Ada Lovelace"); pages the menu does not list use their heading.
- `/verify-email` has one title, whatever the token or outcome.
- `apps/web/index.html` keeps `<title>Project TX</title>`.
- "Ada" is a verified account for `Ada Lovelace` with the password `correct horse battery` (existing `loggedInAda` helper in `tests/e2e/src/web.spec.ts`).
- Tests name their requirement ID first (`docs/rules/testing.md`); E2E has no fixed waits.

## Requirements

### WEB-22: The browser tab names the page (product) — tracer bullet

Visitor not logged in opens `/login`, `/register`, `/verify-email?token=nope`, `/no-such-page`; Ada opens `/`, `/about-me`, `/personal-details`, `/change-password`. The document title on each is exactly:

| Address                    | Title                                |
| -------------------------- | ------------------------------------ |
| `/login`                   | `Log in · Project TX`                |
| `/register`                | `Create an account · Project TX`     |
| `/verify-email?token=nope` | `Verify your email · Project TX`     |
| `/no-such-page`            | `Page not found · Project TX`        |
| `/`                        | `Home · Project TX`                  |
| `/about-me`                | `About me · Project TX`              |
| `/personal-details`        | `Edit personal details · Project TX` |
| `/change-password`         | `Change password · Project TX`       |

Tracer bullet: `/login` showing `Log in · Project TX`, end to end.

### WEB-23: The browser tab title follows the visitor (product)

Ada on `/` presses "About me" in the menu → `About me · Project TX`; browser back → `Home · Project TX`; presses "Log out" → `Log in · Project TX`; no reload in between.

### WTITLE-1: Each page has its own title (module)

`pageTitle` gives exactly: `/login` → `Log in · Project TX`; `/register` → `Create an account · Project TX`; `/verify-email` → `Verify your email · Project TX`; `/` → `Home · Project TX`; `/about-me` → `About me · Project TX`; `/personal-details` → `Edit personal details · Project TX`; `/change-password` → `Change password · Project TX`.

### WTITLE-2: A path the app does not route is not found (module)

`/no-such-page`, `""`, `/login/`, `/about-me/`, `/LOGIN`, `/about-me/extra`, `constructor`, `__proto__` → `Page not found · Project TX`.

### WTITLE-3: Every other path is not found (property)

For every string not among the seven WTITLE-1 paths, `pageTitle` gives `Page not found · Project TX`.

## Safeguards

- The seven paths in `pageTitle` are the paths `App` routes to a page other than the not-found page — no fast test lists `App`'s routes; review compares the two lists by hand (also in `specs/modules/web-title.md`).
- `apps/web/index.html` keeps `<title>Project TX</title>` as the title before the app runs — static markup the app replaces at once; not worth a test.

## Contracts

None. `pageTitle` is internal to `apps/web` and crosses no seam.

## File map

| File                                  | Change   | Responsibility                                                   |
| ------------------------------------- | -------- | ---------------------------------------------------------------- |
| `specs/product/web.md`                | modified | WEB-22, WEB-23 `[draft]` (judge, done)                           |
| `specs/modules/web-title.md`          | created  | WTITLE-1..3 for `pageTitle` (judge, done)                        |
| `apps/web/src/title.ts`               | created  | `pageTitle(path)`: path → title (judge stub; implementer fills)  |
| `apps/web/src/title.test.ts`          | create   | unit tests WTITLE-1, WTITLE-2                                    |
| `apps/web/src/title.property.test.ts` | create   | property test WTITLE-3                                           |
| `apps/web/src/App.tsx`                | modify   | effect setting `document.title = pageTitle(path)` on path change |
| `tests/e2e/src/web.spec.ts`           | modify   | E2E tests WEB-22, WEB-23                                         |

## Tasks

### Task 1: `pageTitle` maps a path to its title

- **Files:** modify `apps/web/src/title.ts` (replace the stub body and drop its `eslint-disable` line); test `apps/web/src/title.test.ts`, `apps/web/src/title.property.test.ts`.
- **Requirements:** WTITLE-1, WTITLE-2, WTITLE-3.
- **Interfaces:** Produces `export function pageTitle(path: string): string` (never throws).
- **Proves:**
  - WTITLE-1: one row per path, exact string equality (a wrong name, a swapped path or a wrong separator fails one row).
  - WTITLE-2: each listed input gives exactly `Page not found · Project TX` (catches prefix/case-insensitive/trailing-slash matching and prototype-key lookups).
  - WTITLE-3: fast-check strings, built from the spec (arbitrary strings plus `/`-prefixed strings), excluding only the seven paths → not-found title.
- **Approach:** a `ReadonlyMap<string, string>` of path → name with fallback `"Page not found"`, joined with `" · Project TX"`; a `Map`, not an object literal, so `constructor` and `__proto__` miss.

### Task 2: The app sets the document title (tracer bullet first)

- **Files:** modify `apps/web/src/App.tsx`; test `tests/e2e/src/web.spec.ts`.
- **Requirements:** WEB-22, WEB-23 (tests written once the owner lifts `[draft]`; until then `pnpm check:spec-ids` reports them).
- **Interfaces:** Consumes `pageTitle(path: string): string` (Task 1) and `usePath(): string` (existing `navigation.ts`).
- **Proves:**
  - WEB-22: for each table row, after `goto(address)` (Ada's rows after `loggedInAda`), `expect(page).toHaveTitle` with the exact string (not a regex). Start with `/login`.
  - WEB-23: Ada on `/` has `Home · Project TX`; set a marker on `window`; click menu link "About me" → `About me · Project TX`; `page.goBack()` → `Home · Project TX`; click button "Log out" → URL `/login` and `Log in · Project TX`; the marker is still set (no reload).
- **Approach:** `useEffect(() => { document.title = pageTitle(path); }, [path])` in `App`; no per-page code.

## Review Focus

1. Logged-out visitor opens `/` or `/about-me` and is redirected to `/login` → title `Log in · Project TX` once there. Covered by WEB-23 (log out redirects through the same path subscription) and WTITLE-1.
2. Back/forward button (popstate) → title follows the page shown. Covered by WEB-23.
3. `/login/`, `/about-me/` or `/LOGIN` show the not-found page → `Page not found · Project TX`, matching the page. Covered by WTITLE-2.
4. `/verify-email` with a valid, used or missing token, or a query on any page → always the path's title. Covered by WEB-22 (`?token=nope`) and WTITLE-1 (path only).
5. A page added to `App` later without a title entry → tab would say "Page not found". Covered by the safeguard.

## Rulings

- Ruling (how): title set once in `App` from the path, not by each page — one place, follows push, popstate and redirects via `usePath` — cost if wrong: a later dynamic per-page title needs a small hook refactor. (A, B)
- Ruling (how): names live in `title.ts`, not imported from `Menu.tsx` — the table also covers pages outside the menu, and the menu's arrays split by login state — cost if wrong: a menu rename is made twice; WEB-22 catches drift. (A)
- Ruling (what): the title depends on the pathname only, not on login or load state (a logged-in visitor on `/login` sees `Log in · Project TX`; a redirecting page shows its own title until the redirect lands) — narrower reading; the issue maps addresses to titles — cost if wrong: a brief flash of the source page's title. (A, B)
- Ruling (what): a logged-out visit to `/` gets no title requirement of its own — it redirects and the title follows the path — cost if wrong: a brief flash of `Home`. (B)
- Ruling (what): `index.html` keeps `Project TX` — the issue speaks only of pages; narrowest change — cost if wrong: a visitor without JavaScript sees the old title. (A, B as safeguard)
- Ruling (how): unknown paths, including trailing slash and other case, get the not-found title — it matches `App`'s exact path comparison — cost if wrong: none while the router stays exact. (B)
- Ruling (how): the module requirements go in a new draft module spec `specs/modules/web-title.md` (`WTITLE`), not as WEB-24 in the product spec — product specs drive E2E only and are hard-locked, the issue names only WEB-22 and WEB-23 for `web.md`, and each small web module has its own spec (`web-theme.md`, `web-forms.md`) — cost if wrong: one extra spec file. (judge)
- Ruling (how): `Map` lookup, and `constructor`/`__proto__` in WTITLE-2 — an object-literal lookup would return prototype members for those keys — cost if wrong: two extra example rows. (judge)
- Ruling (how): `specs/modules/web.md` (WAPP, approved) is not edited — its prose lists four helper modules; changing an approved spec's text is not needed for this task — cost if wrong: that list is one module short until the next edit. (judge)

## Divergences

- **how — module requirement location.** A: WEB-24 in `specs/product/web.md`. B: same. Decision: neither; `WTITLE-1..3` in new `specs/modules/web-title.md`. Why: unit tests come from module specs (`docs/rules/testing.md`), and the product spec is hard-locked to what the issue approved.
- **how — task split.** A: Task 1 `pageTitle` + unit tests, Task 2 `App` + E2E. B: one task. Decision: A. Why: a reviewer can reject the mapping while approving the wiring, and each has its own test cycle.
- **how — not-found edge examples.** A: `""`, `/login/`, `/LOGIN`, `/about-me/extra`. B: `/about-me/`, `/LOGIN`, `""`. Decision: union, plus `constructor`, `__proto__`, and a WTITLE-3 property. Why: kills prefix, case and prototype-lookup mutants.
- **how — lookup structure.** A: `ReadonlyMap`. B: `Record<string,string>`. Decision: A. Why: a `Record` lookup returns `Object.prototype` members for `constructor`.
- **how — safeguards.** A: route-list agreement; title never holds name/email/token. B: `index.html` stays `Project TX`. Decision: route-list agreement and `index.html`; drop the name/email safeguard. Why: `pageTitle` takes only the path, so it cannot hold visitor data, and WEB-22 pins `/` exactly.
- **what — `index.html`.** A: ruling, keep `Project TX`. B: safeguard, same. Decision: both (ruling + safeguard); same behaviour.
- **what — logged-out `/` title.** A: covered by the path-only ruling. B: explicit ruling, no own requirement. Decision: kept B's ruling; same narrower reading.
