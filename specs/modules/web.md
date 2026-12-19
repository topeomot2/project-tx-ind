---
id: WAPP
status: approved
issue: 46
contracts: []
---

# Web app

Where it lives: `apps/web`

## Purpose

The React app that shows the pages in `specs/product/web.md` and
`specs/product/about-me.md`, in the light or dark theme of
`specs/product/theme.md`, with the menu of pages of
`specs/product/navigation.md`. Vite builds
it into static files that any static host can serve. It calls the api at
`VITE_API_URL`, which may be another origin (`specs/product/web-access.md`). The pages
are checked by the E2E tests for that spec; the logic behind them lives in
four small modules with their own specs: `web-client.md` (talks to the
api), `web-session.md` (keeps the session), `web-forms.md` (checks the
forms) and `web-theme.md` (keeps the theme choice). Every page is shown
under a `<header>` holding the menu (`<nav aria-label="Main">`,
`specs/product/navigation.md`) and then the select "Theme"
(`specs/product/theme.md`); the `prefers-color-scheme` media query in the
CSS shows the "System" theme, and `src/main.tsx` sets a chosen theme as
`data-theme` before the first render. The app builds the menu from the
current path and `session.token()`, read on every render, so it changes
as soon as logging in or out moves to another page. The welcome page no
longer has its own list of links, and the log in, register and verify
email pages no longer link to each other: the menu holds those links.

## Interface

### Exports

None: it is an app. `src/main.tsx` mounts it on `index.html`.

### Error modes

| Situation                                    | Result                                            |
| -------------------------------------------- | ------------------------------------------------- |
| The api answers in a way the client throws   | The page shows "Something went wrong. Try again." |
| The saved session is expired or not accepted | The visitor is sent to `/login`                   |

### Configuration

- `PORT`: the port the dev server and `vite preview` listen on. Default
  `5173`. If the port is taken, the app fails to start rather than move
  to another port.
- `pnpm --filter @repo/web dev`: Vite dev server on `PORT`.
- `pnpm --filter @repo/web start`: builds, then serves the build with
  `vite preview` on `PORT`. The E2E tests use this, with a `PORT` chosen
  for each run (`@repo/run-env`).
- `VITE_API_URL`: the api's base URL, read at build time. Default
  `http://localhost:3000`, the api's default. The api must list the web
  app's origin in `WEB_ORIGINS`.
- Routes: `/register`, `/verify-email`, `/login`, `/`, `/about-me`,
  `/personal-details` (`specs/product/about-me.md`) and `/change-password`
  (`specs/product/web.md`). The static host
  must answer every route with `index.html` (Vite preview does).

## Examples

None: the pages are checked by E2E tests (`specs/product/web.md`).

## Invariants

- None.

## Safeguards

- None beyond `specs/product/web.md`.

## Open questions

- None.
