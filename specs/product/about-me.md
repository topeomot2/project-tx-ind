---
id: ABOUT
status: approved
issue: 94
contracts: [ApiError, RegisterRequest, User, AboutMe, UpdateAboutMeRequest]
---

# About me

## Why

People want to say a few words about themselves. They can write an About
Me when they register, change it later on an "Edit personal details"
page, and read it with their name on an "About me" page. The email and
the password cannot be changed there.

## Requirements

The api routes are `GET /users/me/about` and `PUT /users/me/about`. The
web pages are `/about-me` and `/personal-details`. As in
`specs/product/web.md`, tests run the web app and the api on different
origins, read emails from Mailpit, and find elements by role and
accessible name. "Ada" is a verified account for `Ada Lovelace` with
the password `correct horse battery`. `<NUL>` stands for the null
character, U+0000.

### ABOUT-1: Registering with an About Me keeps it

- **Given** no account exists for a fresh email
- **When** a caller registers with a `RegisterRequest` body
  `{ name: "Ada Lovelace", email, password: "correct horse battery", aboutMe: "  I write notes on the Analytical Engine.  " }`,
  verifies the email, logs in with token `T` and sends
  `GET /users/me/about` with `Authorization: Bearer T`
- **Then** registering gets `201` and a `User` body as in USER-1, and
  the `GET` gets `200` and an `AboutMe` body
  `{ name: "Ada Lovelace", aboutMe: "I write notes on the Analytical Engine." }`
  (outer spaces trimmed)

### ABOUT-2: Registering without an About Me leaves it empty

- **Given** a caller registered without `aboutMe`, verified and logged
  in with token `T`
- **When** they send `GET /users/me/about` with token `T`
- **Then** they get `200` and `{ name: "Ada Lovelace", aboutMe: "" }`

### ABOUT-3: A logged-in user can change their About Me

- **Given** Ada is logged in with token `T`
- **When** a caller sends `PUT /users/me/about` with token `T` and an
  `UpdateAboutMeRequest` body `{ aboutMe: "I like engines.\nAnd poetry." }`
- **Then** it gets `200` and
  `{ name: "Ada Lovelace", aboutMe: "I like engines.\nAnd poetry." }`;
  `GET /users/me/about` gives the same; `T` still works and the password
  still logs in

### ABOUT-4: Changing the About Me cannot change the name, email or password

- **Given** Ada is logged in with token `T`
- **When** a caller sends `PUT /users/me/about` with token `T` and
  `{ aboutMe: "x" }` plus `email: "eve@example.com"`; plus
  `name: "Eve"`; plus `password: "a whole new password"`
- **Then** each gets `400` and `code: "validation_failed"`;
  `GET /users/me` still shows Ada's name and email, her About Me is
  unchanged and `correct horse battery` still logs in

### ABOUT-5: An About Me has at most 1000 characters

- **Given** the api is running and Ada is logged in with token `T`
- **When** a caller registers a fresh email with an `aboutMe` of 1001
  characters, and sends `PUT /users/me/about` with token `T` and an
  `aboutMe` of 1001 characters
- **Then** both get `400` and `code: "validation_failed"`; no account is
  created for that email and Ada's About Me is unchanged. With 1000
  characters, both succeed.

### ABOUT-6: The About Me routes need a valid session

- **Given** the api is running
- **When** a caller sends `GET /users/me/about` or `PUT /users/me/about`
  with no `Authorization` header, with a value that is not a JWT, or
  with a JWT the api did not sign
- **Then** it gets `401` and `code: "unauthenticated"`

### ABOUT-7: A visitor can write an About Me when registering

The tracer bullet.

- **Given** no account exists for a fresh email
- **When** a visitor opens `/register`, fills in "Name", "Email" and
  "Password", fills in the optional text box "About me" with
  `I write notes on the Analytical Engine.`, presses "Create account",
  opens the link in the email, logs in, and presses the link "About me"
  on the welcome page
- **Then** they are on `/about-me` and see the heading "About me", the
  name `Ada Lovelace` and the text
  `I write notes on the Analytical Engine.`

### ABOUT-8: An empty About Me says so

- **Given** a visitor registered leaving "About me" empty, and is logged
  in
- **When** they open `/about-me`
- **Then** they see `Ada Lovelace` and the text
  "You have not written anything about yourself yet."

### ABOUT-9: A visitor can change their About Me in Edit personal details

- **Given** a visitor is logged in and on `/`
- **When** they press the link "Edit personal details"
- **Then** they are on `/personal-details` and see the heading
  "Edit personal details", their name and email as text, and the text
  box "About me" holding their current About Me; when they replace it
  with `I like engines.` and press "Save", they are on `/about-me` and
  see `I like engines.`, and after a reload they still see it

### ABOUT-10: Edit personal details cannot change the email or password

- **Given** a visitor is logged in
- **When** they open `/personal-details`
- **Then** the only text box is "About me": there is no field named
  "Name", "Email" or "Password", and no password field

### ABOUT-11: The About Me field checks its length before sending

- **Given** a visitor is on `/register` with valid name, email and
  password, or logged in on `/personal-details`
- **When** they type 1001 characters into "About me" and press
  "Create account" or "Save"
- **Then** they stay on the page and see "About me has at most 1000
  characters." next to the field; nothing is sent, so logging in with
  that email fails, and the About me page is unchanged

### ABOUT-12: The About Me pages need a logged-in visitor

- **Given** a visitor who has not logged in
- **When** they open `/about-me` or `/personal-details`
- **Then** they are sent to `/login` and see the heading "Log in"

### ABOUT-13: An About Me is shown as plain text

- **Given** a visitor saved the About Me
  `<b>Hi</b> <script>alert(1)</script>` and two lines
- **When** they open `/about-me`
- **Then** they see those characters as written, with the line break
  kept; nothing is bold and no script runs

### ABOUT-14: The About me page has an edit button

- **Given** a visitor is logged in and on `/about-me`, with or without an
  About Me
- **When** they press the button "Edit"
- **Then** they are on `/personal-details`, the "About me" text box holds
  their current About Me, and after "Save" they are back on `/about-me`
  (ABOUT-9)

### ABOUT-15: Changing the About Me refuses a null character

- **Given** Ada is logged in with token `T` and her About Me is `I like engines.`
- **When** a caller sends `PUT /users/me/about` with token `T` and `{ aboutMe: "x<NUL>y" }`
- **Then** it gets status `400` and an `ApiError` with `code: "validation_failed"`, and `GET /users/me/about` still gives `I like engines.`

## Out of scope

- Seeing another user's About Me: the page shows only the logged-in
  user's own.
- Changing the name, email or password on the personal details page.
- Formatting in an About Me (Markdown, links, pictures).

## Safeguards

- None.

## Open questions

Answered by Temitope, 2026-11-30, by approving issue #15:

- "Composite field" in the request is read as an optional "About me" text
  box on the register form, next to Name, Email and Password.
- An About Me is plain text: outer spaces are trimmed, then 0 to 1000
  characters (Unicode code points), line breaks kept. Empty means "none".
- Only the name and the About Me are shown on the About me page, and only
  to that user. The name stays read-only for now, as the request asks.
- The About Me has its own routes and `AboutMe` contract instead of a new
  key on `User`, so `User` and every test that reads it stay unchanged.

Answered by Temitope, 2026-12-20, by approving issue #94:

- An About Me with a null character (U+0000) is refused, not cleaned
  (ABOUT-15). The web app's messages stay as they are, because nobody
  can type this character there.
