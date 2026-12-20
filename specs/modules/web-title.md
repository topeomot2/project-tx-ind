---
id: WTITLE
status: approved
issue: 85
contracts: []
---

# Web page titles

Where it lives: `apps/web/src/title.ts`

## Purpose

Gives the browser tab title for each page of the web app from its path
alone (WEB-22 and WEB-23 in `specs/product/web.md`): the page's name, then
` · Project TX`. The names are the ones the menu uses; pages the menu does
not list use their heading. It does not set the title: `App` sets
`document.title` from it whenever the path changes.

## Interface

### Exports

| Export      | Kind     | Summary                                               |
| ----------- | -------- | ----------------------------------------------------- |
| `pageTitle` | function | `pageTitle(path: string): string`: the document title |

- `path` is `location.pathname`: no query string, no hash.
- The separator is a space, U+00B7 MIDDLE DOT, a space.

### Error modes

| Situation                              | Result                          |
| -------------------------------------- | ------------------------------- |
| A path the app does not route, or `""` | `"Page not found · Project TX"` |

`pageTitle` never throws.

### Configuration

- None.

## Examples

### WTITLE-1: Each page has its own title

- **Input:** each path below
- **Expected:** exactly the title beside it

| Path                | Title                                |
| ------------------- | ------------------------------------ |
| `/login`            | `Log in · Project TX`                |
| `/register`         | `Create an account · Project TX`     |
| `/verify-email`     | `Verify your email · Project TX`     |
| `/`                 | `Home · Project TX`                  |
| `/about-me`         | `About me · Project TX`              |
| `/personal-details` | `Edit personal details · Project TX` |
| `/change-password`  | `Change password · Project TX`       |

### WTITLE-2: A path the app does not route is not found

- **Input:** `/no-such-page`, `""`, `/login/`, `/about-me/`, `/LOGIN`,
  `/about-me/extra`, `constructor`, `__proto__`
- **Expected:** `"Page not found · Project TX"` each time

## Invariants

### WTITLE-3: Every other path is not found

For every string that is not one of the seven paths in WTITLE-1,
`pageTitle` gives `"Page not found · Project TX"`.

## Safeguards

- The seven paths in `pageTitle` are the paths `App` routes to a page
  other than the not-found page: no fast test can list `App`'s routes, so
  review compares the two lists by hand.
- `apps/web/index.html` keeps `<title>Project TX</title>`, the title
  before the app runs: it is static markup the app replaces at once.

## Open questions

- None.
