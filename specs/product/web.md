---
id: WEB
status: approved
issue: 86
contracts:
  [
    ApiError,
    RegisterRequest,
    User,
    LogInRequest,
    Session,
    VerifyEmailRequest,
    ResendVerificationRequest,
    ChangePasswordRequest,
    UpdateNameRequest,
  ]
---

# Web app: register, verify, log in, log out

## Why

People need a page in the browser to create an account, verify their
email, log in and log out, instead of calling the api by hand. After logging in they see a
welcome page with their name. It is the first frontend app, `apps/web`,
and it uses the api only through the routes in `specs/product/users.md`.

## Requirements

A **visitor** is someone using the web app in a browser. The pages are
`/register`, `/verify-email`, `/login`, `/` (the welcome page),
`/change-password` and `/change-name`.
Tests run the web app and the api on different origins
(`specs/product/web-access.md`) and read emails from Mailpit. Labels, headings,
buttons and messages are quoted exactly; tests find elements by their
role and accessible name. In WEB-14 to WEB-20 and WEB-24 to WEB-27, "Ada" is a verified
account for `Ada Lovelace` with the password `correct horse battery`.

### WEB-1: A visitor can register and is asked to check their email

- **Given** no account exists for a fresh email
- **When** a visitor opens `/register`, fills in "Name" with
  `Ada Lovelace`, "Email" with that email and "Password" with
  `correct horse battery`, and presses "Create account"
- **Then** they see the heading "Check your email" and the text
  "We sent a link to <email>. Open it to verify your email.", and one
  verification email reaches that address (VERIFY-1)

### WEB-2: Registering a taken email says so

- **Given** an account exists for an email
- **When** a visitor registers that email again, in upper case
- **Then** they stay on `/register` and see the alert
  "An account with this email already exists."

### WEB-3: The register form checks the fields before sending

- **Given** the visitor is on `/register`
- **When** they press "Create account" with a blank name, the email `ada`
  and a 14-character password
- **Then** they stay on `/register` and see, next to each field,
  "Enter a name of 1 to 100 characters.",
  "Enter a valid email address." and
  "A password has 15 to 128 characters."; no account is created, so
  logging in with that email afterwards fails

### WEB-4: A registered visitor can log in

- **Given** a verified account for `Ada Lovelace` exists
- **When** a visitor opens `/login`, fills in "Email" and "Password" and
  presses "Log in"
- **Then** they are on `/` and see the heading "Welcome, Ada Lovelace"

### WEB-5: Logging in with wrong credentials does not say which part was wrong

- **Given** an account exists
- **When** a visitor logs in with the right email and a wrong password, or
  with an email that has no account
- **Then** both times they stay on `/login` and see the alert
  "The email or password is wrong."

### WEB-6: A logged-in visitor stays logged in after a reload

- **Given** a visitor has logged in and sees the welcome page
- **When** they reload the page
- **Then** they still see "Welcome, Ada Lovelace"

### WEB-7: A visitor can log out

- **Given** a visitor is logged in and on `/`
- **When** they press "Log out"
- **Then** they are on `/login`, and opening `/` again shows the login
  form, not the welcome page

### WEB-8: The welcome page needs a logged-in visitor

- **Given** a visitor who has not logged in
- **When** they open `/`
- **Then** they are sent to `/login` and see the heading "Log in"

### WEB-9: Logging out in one browser logs out the others

- **Given** the same account is logged in in two browsers, A and B
- **When** the visitor presses "Log out" in A and then reloads `/` in B
- **Then** B is sent to `/login` (logging out ends every session,
  USER-13)

### WEB-10: A failing api shows a general error

- **Given** a visitor is on `/login` and the api answers
  `POST /sessions` with status `500`
- **When** they log in
- **Then** they stay on `/login` and see the alert
  "Something went wrong. Try again."

### WEB-11: Opening the link verifies the email

- **Given** a visitor registered and got the email
- **When** they open its link
- **Then** they see the heading "Your email is verified" and a link
  "Log in"; following it and logging in shows "Welcome, Ada Lovelace"

### WEB-12: A used or broken link says so

- **Given** a link that was already used, or `/verify-email?token=nope`
- **When** a visitor opens it
- **Then** they see the alert "This link is not valid. Ask for a new one
  by logging in."

### WEB-13: Logging in before verifying offers a new link

- **Given** a visitor registered and has not opened the link
- **When** they log in with the right email and password
- **Then** they stay on `/login` and see the alert
  "Verify your email first. We sent you a link." and a button
  "Send the link again"; pressing it shows "We sent a new link." and a
  second email reaches the address

### WEB-14: A logged-in visitor can change their password

The tracer bullet.

- **Given** a visitor is logged in as Ada and on `/`
- **When** they press the link "Change password", fill in "Current password" with `correct horse battery`, "New password" and "Confirm new password" with `tr0ub4dor & 3 more`, and press "Change password"
- **Then** the link takes them to `/change-password` with the heading "Change password", where all three fields are password fields (`type="password"`); after pressing the button they see the status "Your password is changed."; they are still logged in, so reloading `/` shows "Welcome, Ada Lovelace"; after logging out, logging in with `tr0ub4dor & 3 more` shows the welcome page and logging in with `correct horse battery` shows "The email or password is wrong."

### WEB-15: A wrong current password says so

- **Given** a visitor is logged in as Ada and on `/change-password`
- **When** they fill in "Current password" with `not the password`, "New password" and "Confirm new password" with `tr0ub4dor & 3 more`, and press "Change password"
- **Then** they stay on `/change-password` and see the alert "The current password is wrong."; they are still logged in, so reloading `/` shows "Welcome, Ada Lovelace", and `correct horse battery` still logs in

### WEB-16: The change password form checks the fields before sending

- **Given** a visitor is logged in as Ada and on `/change-password`
- **When** they leave "Current password" empty, fill in "New password" with a 14-character password and "Confirm new password" with `something else entirely`, and press "Change password"
- **Then** they stay on `/change-password` and see, next to each field, "Enter your current password.", "A password has 15 to 128 characters." and "The new passwords do not match."; nothing is sent, so `correct horse battery` still logs in

### WEB-17: Changing the password logs out the other browsers

- **Given** Ada is logged in in two browsers, A and B
- **When** the visitor changes the password in A as in WEB-14, then reloads `/` in B and in A
- **Then** B is sent to `/login` (changing the password ends every older token, USER-9), and A still shows "Welcome, Ada Lovelace"

### WEB-18: The change password page needs a logged-in visitor

- **Given** a visitor who has not logged in
- **When** they open `/change-password`
- **Then** they are sent to `/login` and see the heading "Log in"

### WEB-19: A session ended elsewhere sends the visitor to log in

- **Given** Ada is logged in in two browsers, A and B, and B is on `/change-password`
- **When** the visitor presses "Log out" in A, then fills in the form in B as in WEB-14 and presses "Change password"
- **Then** B is sent to `/login` and sees the heading "Log in", and `correct horse battery` still logs in

### WEB-20: A failing api shows a general error on the change password page

- **Given** a visitor is logged in as Ada and on `/change-password`, and the api answers `PUT /users/me/password` with status `500`
- **When** they fill in the form as in WEB-14 and press "Change password"
- **Then** they stay on `/change-password` and see the alert "Something went wrong. Try again."

### WEB-21: An address the web app does not know says so

- **Given** a visitor who has not logged in, and a visitor logged in as Ada (a verified account for `Ada Lovelace` with the password `correct horse battery`)
- **When** each opens `/no-such-page`
- **Then** each stays on `/no-such-page` and sees the heading "Page not found" and the text "There is no page at /no-such-page."; the menu (NAV-1 for the visitor who has not logged in, NAV-2 for Ada) is shown and none of its links is current

### WEB-22: The browser tab names the page

- **Given** a visitor who has not logged in, and a visitor logged in as Ada (a verified account for `Ada Lovelace` with the password `correct horse battery`)
- **When** the visitor who has not logged in opens `/login`, `/register`, `/verify-email?token=nope` and `/no-such-page`, and Ada opens `/`, `/about-me`, `/personal-details` and `/change-password`
- **Then** the document title on each page is exactly:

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

### WEB-23: The browser tab title follows the visitor

- **Given** a visitor logged in as Ada, on `/`
- **When** they press "About me" in the menu, then go back with the browser's back button, then press "Log out"
- **Then** the document title is `About me · Project TX`, then `Home · Project TX`, then `Log in · Project TX`, without a reload of the page

### WEB-24: A logged-in visitor can change their name

The tracer bullet.

- **Given** a visitor is logged in as Ada and on `/personal-details`
- **When** they press the button "Change name", replace the text in "Name" with `Ada King` and press "Save"
- **Then** the button takes them to `/change-name` with the heading "Change name", the document title `Change name · Project TX` and the text box "Name" holding `Ada Lovelace`; after "Save" they are on `/personal-details`, which shows `Ada King`; `/about-me` shows `Ada King`, and `/` shows "Welcome, Ada King", also after a reload

### WEB-25: The change name form checks the name before sending

- **Given** a visitor is logged in as Ada and on `/change-name`
- **When** they replace the name with three spaces and press "Save"; then with 101 characters and press "Save"
- **Then** each time they stay on `/change-name` and see "Enter a name of 1 to 100 characters." next to the field; nothing is sent, so `/personal-details` still shows `Ada Lovelace`

### WEB-26: The change name page needs a session that still works

- **Given** a visitor who has not logged in; and Ada logged in in two browsers, A and B, with B on `/change-name`
- **When** the first visitor opens `/change-name`; and Ada presses "Log out" in A, then replaces the name with `Ada King` in B and presses "Save"
- **Then** the first visitor and B are each sent to `/login` and see the heading "Log in"; after logging in again, Ada's name is still `Ada Lovelace`

### WEB-27: A failing api shows a general error on the change name page

- **Given** a visitor is logged in as Ada and on `/change-name`, and the api answers `PUT /users/me/name` with status `500`
- **When** they replace the name with `Ada King` and press "Save"
- **Then** they stay on `/change-name` and see the alert "Something went wrong. Try again."

## Out of scope

- Password reset, email verification, "remember me" choices.
- Styling beyond a plain, readable form. Colours and the light and dark
  themes are in `specs/product/theme.md`.
- Hosting the built web app; any static host works (see `web.md`).

## Safeguards

- The web app never logs or shows the password or the token: no test can
  prove a value is absent from every log line.

## Open questions

Answered by Temitope, 2026-11-28:

- Registering does not log the visitor in. It sends a verification link;
  the visitor opens it, then logs in.
- Bearer tokens, not cookies, so the web app and the api can be on
  different origins (`web-access.md`).

Proposed answers, approved with this spec by Temitope, 2026-11-28:

- The session (token and `expiresAt`) is kept in the browser's
  `localStorage`, so it survives a reload and closing the tab until it
  expires. The trade-off: script injected into the page could read it, so
  the web app adds no third-party scripts.

Proposed answers, approved with issue #85 by Temitope, 2026-12-20:

- The page's name comes first, because a narrow tab shows only the start of its title.
- The names are the ones the menu uses, so `/` is "Home" and not "Welcome, Ada Lovelace". Pages the menu does not list use their heading.
- `/verify-email` keeps one title, whether the link works or not.

Proposed answers, approved with issue #86 by Temitope, 2026-12-20:

- The name has its own page, like the password, instead of a second text box on "Edit personal details": ABOUT-10 says that page has one text box, and it stays true.
- The new name may equal the current one; saving it changes nothing.
- `/change-name` is not in the menu. It is opened from "Edit personal details".
