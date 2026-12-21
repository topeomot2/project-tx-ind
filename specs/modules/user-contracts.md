---
id: UCON
status: approved
issue: 105
contracts:
  [
    RegisterRequest,
    User,
    LogInRequest,
    Session,
    ChangePasswordRequest,
    VerifyEmailRequest,
    ResendVerificationRequest,
    AboutMe,
    UpdateAboutMeRequest,
    UpdateNameRequest,
    RequestPasswordResetRequest,
    ResetPasswordRequest,
  ]
---

# User contracts

Where it lives: `packages/contracts/src/users.ts`, exported from
`@repo/contracts`

## Purpose

The shapes callers send and receive to register, log in and change a
password. Shapes only: no business logic, no I/O. Email case and password
hashing are the api's job, not the contracts'.

## Interface

Everything a caller must know to use this module. Tests use only this.

### Exports

| Export                              | Kind   | Summary                                    |
| ----------------------------------- | ------ | ------------------------------------------ |
| `NameSchema`                        | schema | A user's display name                      |
| `EmailSchema`                       | schema | An email address, at most 254 characters   |
| `PasswordSchema`                    | schema | A password that follows the password rules |
| `RegisterRequestSchema`             | schema | Body of `POST /users`                      |
| `UserSchema`                        | schema | A user as the api shows it                 |
| `LogInRequestSchema`                | schema | Body of `POST /sessions`                   |
| `SessionSchema`                     | schema | Body of a successful log in                |
| `ChangePasswordRequestSchema`       | schema | Body of `PUT /users/me/password`           |
| `VerifyEmailRequestSchema`          | schema | Body of `POST /email-verifications`        |
| `ResendVerificationRequestSchema`   | schema | Body of `POST /email-verifications/resend` |
| `AboutMeTextSchema`                 | schema | An About Me, as text                       |
| `AboutMeSchema`                     | schema | Body of a `/users/me/about` answer         |
| `UpdateAboutMeRequestSchema`        | schema | Body of `PUT /users/me/about`              |
| `UpdateNameRequestSchema`           | schema | Body of `PUT /users/me/name`               |
| `RequestPasswordResetRequestSchema` | schema | Body of `POST /password-resets`            |
| `ResetPasswordRequestSchema`        | schema | Body of `POST /password-resets/confirm`    |

Each schema `XSchema` has a type `X = z.infer<typeof XSchema>`, except
`NameSchema`, `EmailSchema`, `PasswordSchema` and `AboutMeTextSchema`.

- **Name** (`NameSchema`): outer spaces are trimmed, then 1 to 100
  characters; any characters but U+0000; not unique. Parsing returns the trimmed
  name.
- **Password rules** (`PasswordSchema`): 15 to 128 characters, counted as
  Unicode code points (an emoji is one character); any characters; no
  composition rules.
- `RegisterRequest` is `{ name, email, password, aboutMe? }`; `password`
  follows the password rules; `aboutMe` is optional and follows the About
  Me rules.
- **About Me** (`AboutMeTextSchema`): plain text; outer spaces are
  trimmed, then 0 to 1000 characters, counted as Unicode code points;
  any characters but U+0000. Parsing returns the trimmed text.
- `AboutMe` is `{ name, aboutMe }`. Strict.
- `UpdateAboutMeRequest` is `{ aboutMe }`. Strict: any other key (such as
  `email`, `name` or `password`) makes it invalid.
- `UpdateNameRequest` is `{ name }`, a `NameSchema`: the body of
  `PUT /users/me/name`. Strict: any other key makes it invalid.
- `User` is `{ id, name, email }`: `id` is a UUID. Strict: any other key
  (such as a password hash) makes it invalid.
- `LogInRequest` is `{ email, password }`; `password` is any non-empty
  string up to 512 JavaScript characters, so a password set under older
  rules can still log in.
- `Session` is `{ token, expiresAt }`: `token` is a JWT; `expiresAt` is an
  ISO 8601 UTC time. Strict.
- `ChangePasswordRequest` is `{ currentPassword, newPassword }`:
  `currentPassword` is like `LogInRequest.password`; `newPassword` follows
  the password rules.
- `VerifyEmailRequest` is `{ token }`: any non-empty string up to 512
  characters; the api decides whether it is a real token.
- `ResendVerificationRequest` is `{ email }`, an `Email`.
- `RequestPasswordResetRequest` is `{ email }`, an `Email`. `ResetPasswordRequest` is `{ token, password }`: `token` a string of 1 to 512 characters (the api decides if it is real), `password` a `Password`. Both are strict objects: extra keys are refused.

### Error modes

| Situation                | Result                              |
| ------------------------ | ----------------------------------- |
| `parse` on bad input     | throws a `ZodError`                 |
| `safeParse` on bad input | returns `{ success: false, error }` |

### Configuration

- None.

## Examples

`<NUL>` stands for the null character, U+0000.

### UCON-1: RegisterRequest accepts a name, an email and a password that follows the rules

- **Input:** `{ name: "Ada Lovelace", email: "ada@example.com", password: "correct horse battery" }`
- **Expected:** valid

### UCON-2: RegisterRequest rejects bad emails

- **Input:** email `"ada"`, `"ada@"`, `"@example.com"` or `""`
- **Expected:** invalid

### UCON-3: RegisterRequest enforces the password length limits

- **Input:** ASCII passwords of 14, 15, 128 and 129 characters
- **Expected:** invalid, valid, valid, invalid

### UCON-4: RegisterRequest rejects a missing field

- **Input:** the UCON-1 body without `name`, without `email`, and without
  `password`
- **Expected:** invalid each time

### UCON-5: User rejects a body with extra keys

- **Input:** `{ id: "6f1c2a4e-8b3d-4c5e-9f70-1a2b3c4d5e6f", name: "Ada Lovelace", email: "ada@example.com" }`,
  and the same with `passwordHash: "x"` added
- **Expected:** valid; invalid

### UCON-6: LogInRequest accepts a short password but not an empty one

- **Input:** password `"short"`; password `""`
- **Expected:** valid; invalid

### UCON-7: Session needs a JWT and an ISO time

- **Input:** `{ token: <a JWT>, expiresAt: "2026-11-28T12:00:00.000Z" }`;
  the same with `token: "not-a-jwt"`; the same with `expiresAt: "tomorrow"`
- **Expected:** valid; invalid; invalid

### UCON-8: ChangePasswordRequest applies the password rules to the new password only

- **Input:** `currentPassword: "short"` with a 15-character `newPassword`;
  `currentPassword: "correct horse battery"` with a 14-character
  `newPassword`
- **Expected:** valid; invalid

### UCON-10: RegisterRequest trims the name and enforces its length

- **Input:** name `"  Ada Lovelace  "`; `""`; `"   "`; 100 `"a"`s; 101
  `"a"`s
- **Expected:** valid with name `"Ada Lovelace"`; invalid; invalid; valid;
  invalid

### UCON-11: Password length counts code points, not JavaScript characters

- **Input:** passwords of 15, 128 and 129 copies of `"🔑"` (each is two
  JavaScript characters); 14 copies
- **Expected:** valid, valid, invalid; invalid

### UCON-12: VerifyEmailRequest needs a non-empty token

- **Input:** `{ token: "abc" }`; `{ token: "" }`; `{}`; a 513-character
  token
- **Expected:** valid; invalid; invalid; invalid

### UCON-13: ResendVerificationRequest needs an email

- **Input:** `{ email: "ada@example.com" }`; `{ email: "ada" }`; `{}`
- **Expected:** valid; invalid; invalid

### UCON-14: AboutMeText trims and allows up to 1000 characters

- **Input:** `"  Hi  "`; `""`; 1000 `"a"`s; 1001 `"a"`s; 1000 copies of
  `"🔑"`; 1001 copies of `"🔑"`
- **Expected:** valid with `"Hi"`; valid; valid; invalid; valid; invalid

### UCON-15: RegisterRequest's aboutMe is optional

- **Input:** the UCON-1 body; the same with `aboutMe: "Hi"`; with a
  1001-character `aboutMe`; with `aboutMe: 5`
- **Expected:** valid; valid; invalid; invalid

### UCON-16: UpdateAboutMeRequest holds only aboutMe

- **Input:** `{ aboutMe: "Hi" }`; `{}`; `{ aboutMe: "Hi" }` plus
  `email: "eve@example.com"`; plus `name: "Eve"`; plus
  `password: "a whole new password"`
- **Expected:** valid; invalid; invalid; invalid; invalid

### UCON-17: AboutMe is strict

- **Input:** `{ name: "Ada Lovelace", aboutMe: "Hi" }`; the same with
  `email: "ada@example.com"` added
- **Expected:** valid; invalid

### UCON-19: UpdateNameRequest holds only a valid name

- **Input:** `{ name: "  Ada King  " }`; `{ name: "" }`; `{ name: "   " }`; a name of 100 `"a"`s; of 101 `"a"`s; `{}`; `{ name: "Eve" }` plus `email: "eve@example.com"`
- **Expected:** valid with name `"Ada King"`; invalid; invalid; valid; invalid; invalid; invalid

### UCON-21: RequestPasswordResetRequest needs an email

- **Input:** `{ email: "ada@example.com" }`; `{}`; `{ email: "not an email" }`; `{ email: "ada@example.com", password: "x" }`
- **Expected:** parses; refused; refused; refused

### UCON-22: ResetPasswordRequest needs a token and a valid password

- **Input:** `{ token: "k", password: <15 characters> }`; `{ token: "", password: <15 characters> }`; `{ token: <513 characters>, password: <15 characters> }`; `{ token: "k", password: <14 characters> }`; `{ token: "k" }`
- **Expected:** parses; refused; refused; refused; refused

### UCON-20: Name and About Me refuse a null character and no other control character

- **Input:** `NameSchema` with `"A<NUL>da"`, `"<NUL>"`, `"Ada<NUL>"` and `"A<SOH>da"`; `AboutMeTextSchema` with `"x<NUL>y"`, `"<NUL>"`, `"x<SOH>y"` and `"x\n\ty"` (`<SOH>` stands for U+0001)
- **Expected:** invalid, invalid, invalid, valid; invalid, invalid, valid, valid
- **Why:** Postgres cannot store U+0000 in a text column. It can store every other control character.

UCON-18 is an approved invariant that says length alone decides. It
changes to:

## Invariants

### UCON-9: Length alone decides whether a password follows the rules

For every string, `PasswordSchema` accepts it exactly when it has 15 to
128 code points.

### UCON-18: Length and the null character alone decide whether an About Me is valid

For every string, `AboutMeTextSchema` accepts it exactly when its trimmed
form has at most 1000 code points and holds no U+0000.

## Open questions

- None. Password rules answered by Temitope on 2026-11-27 (see
  `specs/product/users.md`).
