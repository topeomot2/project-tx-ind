---
id: THEME
status: approved
issue: 41
contracts: []
---

# Web app: light and dark themes

## Why

People who use a dark system theme, or who read at night, want the web app
dark too. The app follows the system's light or dark setting by default,
and lets the visitor choose a theme themselves on any page.

## Requirements

The web app is the one in `specs/product/web.md`; these requirements hold
on every one of its pages (`/register`, `/verify-email`, `/login`, `/`,
`/change-password`, `/about-me`, `/personal-details`). Tests set the
system's setting with Playwright's `colorScheme` (the
`prefers-color-scheme` media feature) and find elements by role and
accessible name. A page is **dark** when the computed `color-scheme` of
its root element is `dark` and the body's background colour has a
relative luminance below `0.05`; it is **light** when that `color-scheme`
is `light` and the luminance is above `0.8`. Contrast is the WCAG 2.2
contrast ratio between an element's computed text colour and the
background colour behind it.

### THEME-1: The app follows a dark system setting

The tracer bullet.

- **Given** a browser whose system setting is dark and that has no theme
  chosen
- **When** a visitor opens `/login`
- **Then** the page is dark, and the select "Theme" shows "System"

### THEME-2: The app follows a light system setting

- **Given** a browser whose system setting is light and that has no theme
  chosen
- **When** a visitor opens `/login`
- **Then** the page is light, and the select "Theme" shows "System"

### THEME-3: A chosen theme wins over the system setting and stays after a reload

- **Given** a browser whose system setting is light, on `/login`
- **When** the visitor chooses "Dark" in "Theme", reloads, then opens
  `/register`
- **Then** the page is dark straight after choosing, after the reload and
  on `/register`, and "Theme" shows "Dark" each time; then, with the
  system setting switched to dark, choosing "Light" makes the page light,
  and it stays light after a reload

### THEME-4: Choosing "System" follows the system again, as it changes

- **Given** a browser whose theme is chosen as "Dark", on `/login`, with
  the system setting light
- **When** the visitor chooses "System", then the system setting changes
  to dark without a reload
- **Then** the page is light after choosing "System", then dark after the
  system change; after a reload "Theme" still shows "System"

### THEME-5: The theme choice is on every page, logged in or not

- **Given** a visitor logged in as Ada (a verified account for
  `Ada Lovelace` with the password `correct horse battery`), and a visitor
  who has not logged in
- **When** each opens the pages they can reach: `/register` and `/login`
  for the visitor who has not logged in; `/`, `/about-me`,
  `/personal-details` and `/change-password` for Ada
- **Then** every page has exactly one select "Theme" with the options
  "System", "Light" and "Dark", in that order, and a theme chosen on one
  page is shown on the next

### THEME-6: Text is readable in both themes

An invariant over the pages in THEME-5 and the general error of WEB-10,
each in the light and the dark theme.

- **Given** each page in each theme, including the form messages of WEB-3,
  WEB-5 and WEB-16 and the alert "Something went wrong. Try again."
- **When** the test reads the computed colours of every heading,
  paragraph, label, link, button, input, textarea, select, alert and field
  message
- **Then** each has a contrast of at least `4.5:1` against the background
  behind it, and the border of each input, textarea, select and button has
  a contrast of at least `3:1` against the page background

## Out of scope

- Keeping the choice on the account, so it follows the visitor to other
  browsers: no api change.
- More themes than light and dark (high contrast, custom colours).
- Theming emails sent by the api.

## Safeguards

- No flash of the wrong theme on load: the "System" theme comes from CSS
  alone (`prefers-color-scheme`), and a chosen theme is applied in
  `src/main.tsx` before React renders. A test cannot reliably catch a
  one-frame flash.
- Focus outlines stay visible in both themes: browsers draw focus rings
  differently and no fast test checks them; review checks by hand.
- No text, border or background is faded with CSS `opacity`: THEME-6
  measures computed colours, and browsers apply opacity to a whole
  element and its children as one layer, which computed colours cannot
  show. Review checks by hand that the CSS sets no `opacity` below `1`.
  Decided by Temitope on 2026-12-04, reviewing #45.

## Open questions

Answered when the owner approved issue #41:

- The choice is a native select labelled "Theme" with "System", "Light"
  and "Dark", in a header above each page. A select is one control that
  can also go back to following the system, which a single light/dark
  toggle cannot.
- The default is "System". A pick is kept in this browser's `localStorage`
  and wins over the system setting until the visitor picks "System" again.
- The pick is per browser, not per account, so it also works on the log in
  and register pages before anyone logs in.
- The light theme keeps today's colours; dark uses a near-black background
  (around `#121212`) with light grey text, and lighter link and error
  colours so they keep `4.5:1`.
