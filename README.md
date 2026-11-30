# Project TX: an AI software factory for TypeScript

[![CI](https://github.com/topeomot2/project-tx-ind/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/topeomot2/project-tx-ind/actions/workflows/ci.yml)
[![Mutation testing](https://github.com/topeomot2/project-tx-ind/actions/workflows/mutation.yml/badge.svg)](https://github.com/topeomot2/project-tx-ind/actions/workflows/mutation.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A repository where AI coding agents build features under the same rules a
careful human team would follow, and where scripts, not good intentions,
enforce those rules. A human owner approves what gets built; agents write
the specs, tests and code; hooks and CI make sure the tests came first,
failed for the right reason, and were not weakened to make the code pass.

The product it builds is a small but real web app (user accounts with
email verification, log in and log out), used as the test bed for the
factory itself.

## Why this exists

Coding agents are fast, but left alone they tend to:

- write the code first and the tests after, so the tests prove nothing;
- "fix" a failing test by editing the test, or the spec it came from;
- approve or merge their own work.

This repo makes each of those mechanically hard. Every rule that a script
can check is checked three times: as the agent edits, as it commits, and
again in CI.

## How a feature flows

```mermaid
flowchart LR
    A["Spec issue<br/>(owner adds the<br/>approved label)"] --> B["Spec PR (draft)<br/>spec/&lt;topic&gt; → main<br/>specs, contracts,<br/>stubs, it.todo per ID"]
    B --> C["Impl PR<br/>impl/&lt;topic&gt; → spec/&lt;topic&gt;<br/>todos → tests, red proof,<br/>then code"]
    C --> D["Owner merges impl<br/>into spec/&lt;topic&gt;"]
    D --> E["Owner marks spec PR<br/>ready and merges<br/>into main"]
```

1. **Spec issue.** A spec is proposed as a GitHub issue
   ([template](.github/ISSUE_TEMPLATE/spec.md)) with its requirements and
   contracts. The owner approves it by adding the `approved` label. Only
   the owner's label counts: `pnpm spec:approved <n>` checks who added
   it, and the agent hooks refuse to add or remove that label.
2. **Spec PR (draft).** On `spec/<topic>`, planning writes the spec into
   [`specs/`](specs), the Zod contracts, stubs that throw
   `NotImplemented`, and one `it.todo` (or Playwright `test.fixme`) per
   requirement, named by its ID (`USER-1`, `PWD-8`, ...). Nothing fails
   yet, so CI is green. `pnpm check:todos` allows todos only while the PR
   is a draft.
3. **Impl PR.** On `impl/<topic>`, branched from the spec branch and
   merged back into it, implementation turns every todo into a real test,
   commits, and records a **red proof** (`pnpm red:record` writes
   [`red/<topic>.json`](red)): the new tests fail, and fail for the right
   reason (an assertion or the `NotImplemented` stub, not a typo). Only
   then does code arrive, one requirement at a time, each commit naming
   the IDs it turns green. In CI, `pnpm check:red` checks out the proof's
   commit and re-runs the tests to confirm they really failed before the
   code existed.
4. **Merge.** The owner merges the impl PR into `spec/<topic>`, marks the
   spec PR ready (CI runs again, and now no todo may be left) and merges
   it into `main`.

No CI run is red on purpose. A red run always means something to fix.

## The guards

| Guard                | What it stops                                                                                                                               | Where                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Locked paths**     | Implementation work editing specs, contracts, E2E tests, the rules, CI, or the checks themselves                                            | `locked` in [`factory.json`](factory.json), `pnpm check:locks`, [`CODEOWNERS`](.github/CODEOWNERS) |
| **Fill-only tests**  | Changing or deleting an existing line in a test file or shared fake. Lines may only be added                                                | `fill` in `factory.json`                                                                           |
| **Red proof**        | Tests written after the code, or tests that cannot fail. Once recorded, the tests it covers are locked                                      | `pnpm red:record`, `pnpm check:red`                                                                |
| **Todos**            | A feature merging with a requirement still untested                                                                                         | `pnpm check:todos`                                                                                 |
| **Spec IDs**         | A requirement with no test, or a test with no requirement                                                                                   | `pnpm check:spec-ids`                                                                              |
| **Approval**         | An agent approving a spec (setting `status: approved`, dropping `[draft]`), approving or merging a PR, or skipping hooks with `--no-verify` | Agent hooks, `pnpm spec:approved`                                                                  |
| **PR shape**         | An impl PR aimed at `main`, or a spec PR opened as ready                                                                                    | `pnpm hooks:check-pr`                                                                              |
| **Mutation testing** | Tests that pass but would not notice the code changing                                                                                      | Stryker, nightly ([workflow](.github/workflows/mutation.yml)), report only                         |

### Hooks that work with any agent

The rule logic lives once, in [`packages/checks`](packages/checks)
(`src/hooks.ts`, with its own tests), and three callers use it:

- **Git hooks** via [Lefthook](lefthook.yml), installed by `pnpm install`.
  Pre-commit formats staged files and refuses commits on `main`, edits to
  locked or proved files, changed lines in fill-only files, and code
  before the red proof. Commit-msg checks that post-proof commits name
  their requirement IDs. Pre-push runs everything CI will.
- **Claude Code hooks** in [`.claude/settings.json`](.claude/settings.json)
  check each edit and shell command before it runs, format after it, and
  refuse to let the agent stop until the checks pass (after three tries
  it stops and reports to a human).
- **Any other agent** calls the `pnpm hooks:*` scripts directly, and is
  caught by the git hooks anyway.

CI ([`ci.yml`](.github/workflows/ci.yml)) re-checks everything on every
pull request, so skipping a hook locally gains nothing.

### Skills and rules for agents

[`AGENTS.md`](AGENTS.md) is the entry point every agent reads. It points
to the rules in [`docs/rules/`](docs/rules) (TypeScript, TDD, testing),
the [glossary](docs/GLOSSARY.md), and four skills in
[`.agents/skills/`](.agents/skills): `write-specs`, `implement`,
`tdd-contracts` and `codebase-design`.

## Worked examples

Each of these went through the factory and is linked so you can read the
commits, checks and review.

- **User accounts: register, log in, change password.** Spec PR
  [#3](https://github.com/topeomot2/project-tx-ind/pull/3) into `main`,
  with impl PR [#2](https://github.com/topeomot2/project-tx-ind/pull/2)
  stacked on it. Specs in
  [`specs/product/users.md`](specs/product/users.md) (USER-1 to USER-10)
  and four module specs; scrypt password hashing, HS256 JWTs, a Postgres
  store. This was the first feature, and its review led to the process
  fixes in [#4](https://github.com/topeomot2/project-tx-ind/pull/4).
- **Web app with email verification, log in and log out.** Spec PR
  [#5](https://github.com/topeomot2/project-tx-ind/pull/5) and impl PR
  [#6](https://github.com/topeomot2/project-tx-ind/pull/6): React pages,
  an API client, a session store, SMTP verification emails (Mailpit in
  tests) and CORS.
- **Fast password hashing in tests (PWD-8).**
  [#11](https://github.com/topeomot2/project-tx-ind/pull/11) shows the red
  proof at work: [`red/fast-test-hashing.json`](red/fast-test-hashing.json)
  records PWD-8 failing on `NotImplemented` before the code. Along the
  way, `check:red` correctly rejected a test that could never have failed.

The factory also changes itself through the same PRs:
[#9](https://github.com/topeomot2/project-tx-ind/pull/9) (todos and red
proofs), [#10](https://github.com/topeomot2/project-tx-ind/pull/10)
(hooks on every edit, commit and push) and
[#12](https://github.com/topeomot2/project-tx-ind/pull/12) (approval on
spec issues, which features use from now on).

## Stack

- **Monorepo:** pnpm workspaces, Turborepo, ESM. TypeScript runs directly
  in Node 26 (no build step).
- **API** ([`apps/api`](apps/api)): Hono, Zod, `postgres`, Nodemailer.
- **Web** ([`apps/web`](apps/web)): React 19, Vite.
- **Shared contracts** ([`packages/contracts`](packages/contracts)): Zod
  schemas and types used by both apps.
- **Tests:** Vitest (unit), fast-check (property), Testcontainers with
  Postgres and Mailpit (integration), Playwright (E2E), Stryker (mutation).
- **Quality:** ESLint, Prettier, Lefthook, GitHub Actions.

## Layout

```
apps/api, apps/web     the product
packages/contracts     shared Zod schemas (locked)
packages/checks        the factory's checks and hooks, with their tests (locked)
packages/config        shared tsconfig, ESLint, Prettier, Vitest settings
packages/services      starts compose.yaml services for tests
specs/product          what callers can observe, tested end to end
specs/modules          one module's interface, unit and property tested
tests/e2e              Playwright tests
red/                   red proofs, one per topic
factory.json           apps, services, locked and fill-only paths, approvers
```

## Quick start

Needs Node 26 (see [`.nvmrc`](.nvmrc)), pnpm, and Docker for the
integration and E2E tests.

```sh
pnpm install            # also installs the git hooks (Lefthook)
cp .env.example .env
pnpm check              # typecheck, lint, unit and property tests
pnpm test:integration   # against real Postgres and Mailpit (Docker)
pnpm test:e2e           # starts services and apps, runs Playwright
pnpm services:up        # Postgres and Mailpit for local dev
pnpm dev                # run the apps in watch mode
```

The factory's own checks:

```sh
pnpm check:spec-ids     # every requirement has a test, and back
pnpm check:locks        # this branch only changes what its kind of work may
pnpm check:todos        # no todo left, except on a draft spec PR
pnpm check:red          # the red proof holds
pnpm hooks:done         # everything "done" needs, as CI runs it
pnpm test:mutation      # Stryker (slow)
```

## Status and limits

This is a working prototype run by one owner, not a product. Known gaps:

- A changed requirement (as opposed to a new one) has no marker of its
  own yet, so it goes through a single spec PR and human review.
- Mutation testing reports scores but does not fail the build.
- Some safeguards, such as keeping production password settings at their
  OWASP values, are checked by review rather than by a test.

## License

[MIT](LICENSE). Notices for adapted third-party text are in
[`LICENSES/`](LICENSES).
