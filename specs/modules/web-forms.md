---
id: WFORM
status: approved
issue: 35
contracts:
  [
    RegisterRequest,
    UpdateAboutMeRequest,
    ChangePasswordRequest,
    UpdateNameRequest,
  ]
---

# Web form checks

Where it lives: `apps/web/src/forms.ts`

## Purpose

Checks the register form, the About Me form, the change password form
and the change name form in the browser before
they are sent, and gives the
message to show next to each field, so the visitor finds mistakes without
a round trip. The api checks again (USER-3); this module only spares the
visitor a request.

## Interface

### Exports

| Export                 | Kind     | Summary                                                                                           |
| ---------------------- | -------- | ------------------------------------------------------------------------------------------------- |
| `registerErrors`       | function | `registerErrors({ name, email, password, aboutMe? })`: `RegisterErrors`                           |
| `RegisterErrors`       | type     | `{ name?: string, email?: string, password?: string, aboutMe?: string }`                          |
| `aboutMeErrors`        | function | `aboutMeErrors({ aboutMe })`: `{ aboutMe?: string }`, checked with `UpdateAboutMeRequest`         |
| `changePasswordErrors` | function | `changePasswordErrors({ currentPassword, newPassword, confirmPassword })`: `ChangePasswordErrors` |
| `ChangePasswordErrors` | type     | `{ currentPassword?: string, newPassword?: string, confirmPassword?: string }`                    |
| `nameErrors`           | function | `nameErrors({ name })`: `{ name?: string }`, checked with `UpdateNameRequest`                     |

Inputs are the raw strings from the form. The result has a message for
each field that the `RegisterRequest` contract rejects, and no key for a
field it accepts:

| Field      | Message                                   |
| ---------- | ----------------------------------------- |
| `name`     | `"Enter a name of 1 to 100 characters."`  |
| `email`    | `"Enter a valid email address."`          |
| `password` | `"A password has 15 to 128 characters."`  |
| `aboutMe`  | `"About me has at most 1000 characters."` |

`nameErrors` checks the change name form with the `UpdateNameRequest`
contract. Its message is the register form's name message,
`"Enter a name of 1 to 100 characters."`.

`changePasswordErrors` checks `currentPassword` and `newPassword` with the
`ChangePasswordRequest` contract; `confirmPassword` must equal
`newPassword`. Its messages:

| Field             | Message                                  |
| ----------------- | ---------------------------------------- |
| `currentPassword` | `"Enter your current password."`         |
| `newPassword`     | `"A password has 15 to 128 characters."` |
| `confirmPassword` | `"The new passwords do not match."`      |

### Error modes

- None: it returns messages, it does not throw.

### Configuration

- None.

## Examples

### WFORM-1: A valid form has no messages

- **Input:** `{ name: "Ada Lovelace", email: "ada@example.com", password: "correct horse battery" }`
- **Expected:** `{}`

### WFORM-2: Each bad field gets its message

- **Input:** `{ name: "  ", email: "ada", password: "p".repeat(14) }`
- **Expected:** all three messages, under `name`, `email` and `password`

### WFORM-3: Only the bad field gets a message

- **Input:** a valid form with the name `"a".repeat(101)`; then with the
  password `"p".repeat(129)`
- **Expected:** `{ name: <name message> }`; `{ password: <password message> }`

### WFORM-4: Password length counts characters, not code units

- **Input:** a valid form with the password `"🔑".repeat(15)`
- **Expected:** `{}`

### WFORM-6: The register form checks the About Me

- **Input:** a valid form with `aboutMe: "a".repeat(1001)`; with
  `aboutMe: "a".repeat(1000)`; with no `aboutMe`
- **Expected:** `{ aboutMe: <about me message> }`; `{}`; `{}`

### WFORM-7: The About Me form checks the length

- **Input:** `aboutMeErrors({ aboutMe: "" })`; with 1000 `"a"`s; with
  1001 `"a"`s
- **Expected:** `{}`; `{}`; `{ aboutMe: <about me message> }`

### WFORM-8: The change password form checks each field

- **Input:** `{ currentPassword: "correct horse battery", newPassword: "tr0ub4dor & 3 more", confirmPassword: "tr0ub4dor & 3 more" }`; then `{ currentPassword: "", newPassword: "p".repeat(14), confirmPassword: "something else entirely" }`; then the first form with `confirmPassword: "tr0ub4dor & 3 mor"`; then the first form with `newPassword` and `confirmPassword` both `"🔑".repeat(15)`
- **Expected:** `{}`; all three messages, under `currentPassword`, `newPassword` and `confirmPassword`; `{ confirmPassword: <match message> }`; `{}`

### WFORM-10: The change name form checks the name [draft]

- **Input:** `nameErrors({ name: "Ada King" })`; with `"   "`; with 100
  `"a"`s; with 101 `"a"`s
- **Expected:** `{}`; `{ name: <name message> }`; `{}`;
  `{ name: <name message> }`

## Invariants

### WFORM-5: Any form within the rules has no messages

For every name of 1 to 100 non-space characters (after trimming), every
email built as `<letters>@<letters>.<2 to 6 letters>`, and every password
of 15 to 128 characters, the result is `{}`.

### WFORM-9: Matching passwords within the rules have no messages

An invariant. For every current password of 1 to 512 ASCII characters and every new password of 15 to 128 code points: with `confirmPassword` equal to the new password the result is `{}`, and with any other `confirmPassword` it is exactly `{ confirmPassword: <match message> }`.

## Safeguards

- None.

## Open questions

- None.
