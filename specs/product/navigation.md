---
id: NAV
status: approved
issue: 46
contracts: []
---

# Web app: a menu of pages

## Why

Today a visitor can only move between pages through the links on the
welcome page and a few links inside forms. A menu on every page lets them
reach any page they can use, from anywhere, and shows where they are.

## Requirements

The web app is the one in `specs/product/web.md`. Ada has a verified
account for `Ada Lovelace` with the password `correct horse battery`. The
**menu** is the navigation landmark named "Main" (a
`<nav aria-label="Main">`) inside the page's banner (its `<header>`). A
link is **current** when it has `aria-current="page"`. Tests find elements
by role and accessible name, and keyboard focus with `page.keyboard`.

### NAV-1: A visitor who has not logged in sees the log in and register pages

The tracer bullet.

- **Given** a visitor who has not logged in
- **When** they open `/login`, then press "Create an account" in the menu
- **Then** on `/login` the menu holds exactly the links "Log in"
  (`/login`) and "Create an account" (`/register`), in that order, and
  only "Log in" is current; after pressing, they are on `/register` with
  the heading "Create an account", and only "Create an account" is current

### NAV-2: A logged-in visitor sees the pages for their account

- **Given** a visitor logged in as Ada, on `/`
- **When** they look at the menu
- **Then** it holds exactly the links "Home" (`/`), "About me"
  (`/about-me`), "Edit personal details" (`/personal-details`) and "Change
  password" (`/change-password`), in that order; only "Home" is current,
  and there is no link "Log in" or "Create an account" anywhere on the page

### NAV-3: Each link opens its page and marks it current

- **Given** a visitor logged in as Ada, on `/`
- **When** they press each menu link in turn: "About me", "Edit personal
  details", "Change password", then "Home"
- **Then** each press opens its page, showing the heading "About me",
  "Edit personal details", "Change password", then "Welcome, Ada
  Lovelace", and on each page exactly one menu link is current: the one
  just pressed

### NAV-4: The menu follows logging in and out

- **Given** a visitor who has not logged in, on `/login`
- **When** they log in as Ada, then press "Log out" on the welcome page
- **Then** after logging in the menu is the one of NAV-2, without a
  reload; after logging out they are on `/login` and the menu is the one
  of NAV-1

### NAV-5: Every page has the one menu, and each of its links once

- **Given** a visitor who has not logged in, and a visitor logged in as Ada
- **When** each opens the pages they can reach: `/register`, `/login` and
  `/verify-email?token=nope` for the visitor who has not logged in; `/`,
  `/about-me`, `/personal-details` and `/change-password` for Ada
- **Then** every page has exactly one navigation landmark, which is the
  menu, and the menu comes before the select "Theme"; each menu link's
  name is the name of exactly one link on the page; on
  `/verify-email?token=nope` no link is current

### NAV-6: The menu works with the keyboard

- **Given** a visitor who has not logged in, on `/login`, with nothing
  focused
- **When** they press Tab twice, then Enter
- **Then** the first Tab focuses "Log in", the second focuses "Create an
  account", and Enter opens `/register`

## Out of scope

- A menu that collapses into a button on small screens: two to four short
  links fit on one line.
- "Log out" in the menu: it stays a button on the welcome page (WEB-7).
- Links to pages outside the web app, and a site logo.

## Safeguards

- The current link is shown by more than colour (for example bold and
  underlined) in both themes: how it looks cannot be checked by a fast,
  reliable test; review checks by hand. Its contrast is already checked,
  because THEME-6 reads every link on every page.
- Moving between pages through the menu does not reload the app: each
  link calls the app's `navigate`, like today's links. A test could only
  see a reload indirectly; review checks the code.

## Open questions

Answered when the owner approved issue #46:

- The menu lists pages only. Visitors who have not logged in see "Log in"
  and "Create an account" (the register page's heading); logged-in
  visitors see "Home", "About me", "Edit personal details" and "Change
  password". `/verify-email` is not listed.
- "Log out" stays where it is, on the welcome page. Moving it into the
  header would let a visitor log out from any page.
- The menu sits in the header, before the "Theme" choice, as a plain row
  of links. The page being shown is marked with `aria-current="page"` and
  shown bold and underlined.
- The menu replaces the welcome page's own list of links, and the
  cross-links "Create an account" on the log in page, "Log in" on the
  register page and "Log in" on the verified email page. Keeping them
  would put two links with the same name on those pages, and the existing
  tests press those links by name.
- Whether the visitor is logged in comes from the saved session
  (`specs/modules/web-session.md`), read again each time the page changes.
  A session the api no longer accepts shows the logged-in menu until the
  page sends the visitor to `/login`, which already happens (WEB-19).
