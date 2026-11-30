# Project TX: a software factory for AI coding agents

[![CI](https://github.com/topeomot2/project-tx-ind/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/topeomot2/project-tx-ind/actions/workflows/ci.yml)
[![Mutation testing](https://github.com/topeomot2/project-tx-ind/actions/workflows/mutation.yml/badge.svg)](https://github.com/topeomot2/project-tx-ind/actions/workflows/mutation.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

I wanted to know whether AI coding agents could build real features
without me watching every keystroke, and still produce work I'd trust.
This repo is my answer so far. It's a TypeScript monorepo set up like a
small factory: I decide what gets built, agents write the specs, tests and
code, and a set of scripts makes sure they follow the same discipline I'd
expect from a careful engineer.

The thing being built is a small web app with user accounts, email
verification, log in and log out. It's deliberately ordinary. The
interesting part is the process around it.

## The problem I was solving

Agents are quick, but when I gave them free rein I kept seeing the same
habits. They wrote the code first and the tests afterwards, so the tests
only confirmed whatever the code happened to do. When a test failed, they
sometimes "fixed" it by changing the test, or even the spec. And nothing
stopped them from approving their own work.

Asking nicely in a prompt didn't fix this reliably. So I moved every rule
I could into code. If a script can check it, a script does, and it checks
it three times: while the agent edits, when it commits, and again in CI.

## How a feature gets built

```mermaid
flowchart LR
    A["Spec issue<br/>(I add the<br/>approved label)"] --> B["Spec PR (draft)<br/>specs, contracts,<br/>stubs, a todo<br/>per requirement"]
    B --> C["Impl PR<br/>tests, red proof,<br/>then code"]
    C --> D["I merge impl<br/>into the spec branch"]
    D --> E["I mark the spec PR<br/>ready and merge<br/>into main"]
```

It starts with a **spec issue** on GitHub
([template](.github/ISSUE_TEMPLATE/spec.md)) describing what must be true
and the data contracts involved. We go back and forth on it until I'm
happy, and then I add the `approved` label. Only my label counts:
`pnpm spec:approved <n>` checks who added it, and the agent hooks won't
let an agent add or remove it.

Next comes a **draft spec PR** on a `spec/<topic>` branch. Planning writes
the spec into [`specs/`](specs), the Zod contracts, stubs that throw
`NotImplemented`, and an `it.todo` (or `test.fixme` for Playwright) for
every requirement, named by its ID, like `USER-1` or `PWD-8`. Nothing
fails yet, so CI stays green.

Then an **implementation PR** on `impl/<topic>`, which merges back into
the spec branch. This is where test-driven development gets enforced. The
agent turns every todo into a real test and commits them. Then it runs
`pnpm red:record`, which saves a **red proof** in [`red/`](red): a record
that the new tests fail, and fail for the right reason (an assertion or
the stub, not a typo). Only after that can code arrive, one requirement
at a time, with each commit naming the IDs it turns green. In CI,
`pnpm check:red` goes back to the proof's commit and re-runs the tests to
make sure they really did fail before the code existed.

Finally, **I merge**. The impl PR goes into the spec branch, I mark the
spec PR ready (CI runs again, and now not a single todo may be left), and
I merge it into `main`.

One rule I care about: no CI run is red on purpose. If CI is red,
something needs fixing.

## What keeps the agents honest

- **Locked paths.** Implementation work can read specs, contracts, E2E
  tests, the rules, CI config and the checks themselves, but it can't
  change them. The list lives in [`factory.json`](factory.json), and
  `pnpm check:locks` and [`CODEOWNERS`](.github/CODEOWNERS) back it up.
- **Fill-only tests.** Agents can add lines to test files and shared
  fakes, but can't change or delete a line that's already there. That
  stops the quiet weakening of a test to get it passing.
- **The red proof.** Tests written after the code, or tests that could
  never fail, get caught. Once the proof is recorded, the tests it covers
  are locked too.
- **No leftover todos.** `pnpm check:todos` allows todos only while the
  spec PR is a draft, so nothing merges with a requirement untested.
- **Every requirement has a test.** `pnpm check:spec-ids` checks that
  each approved requirement has a test with its ID, and that every test
  points back to a requirement.
- **Agents don't approve.** They can't mark a spec approved, approve or
  merge a PR, or skip hooks with `--no-verify`. They also can't open a PR
  of the wrong shape, such as an impl PR aimed straight at `main`.
- **Mutation testing.** Stryker runs nightly
  ([workflow](.github/workflows/mutation.yml)) to find tests that pass
  but wouldn't notice if the code changed. For now it reports a score
  rather than failing the build.

### Hooks that work with any agent

I didn't want this tied to one tool, so the rules live once, in
[`packages/checks`](packages/checks) (`src/hooks.ts`, which has its own
tests). Three things call them:

- **Git hooks**, through [Lefthook](lefthook.yml), installed when you run
  `pnpm install`. These run for any agent and any human. Before a commit
  they format the files and refuse anything that breaks the rules above.
  Before a push they run everything CI will.
- **Claude Code hooks** in [`.claude/settings.json`](.claude/settings.json)
  check each edit and shell command before it happens, and won't let the
  agent finish until the checks pass. After three failed tries it stops
  and asks a human.
- **Any other agent** can call the `pnpm hooks:*` scripts directly, and
  the git hooks catch it anyway.

CI ([`ci.yml`](.github/workflows/ci.yml)) checks everything again on every
pull request, so skipping a hook locally doesn't get you anywhere.

Agents start from [`AGENTS.md`](AGENTS.md), which points them to the
rules in [`docs/rules/`](docs/rules), the [glossary](docs/GLOSSARY.md),
and four skills in [`.agents/skills/`](.agents/skills): `write-specs`,
`implement`, `tdd-contracts` and `codebase-design`.

## See it in action

Everything below went through the factory, so you can open the PRs and
read the commits, checks and review.

- **User accounts (register, log in, change password).** Spec PR
  [#3](https://github.com/topeomot2/project-tx-ind/pull/3), with impl PR
  [#2](https://github.com/topeomot2/project-tx-ind/pull/2) stacked on it.
  The spec is [`specs/product/users.md`](specs/product/users.md). This was
  the first feature, and reviewing it showed me gaps in the process,
  which I fixed in [#4](https://github.com/topeomot2/project-tx-ind/pull/4).
- **The web app, with email verification, log in and log out.** Spec PR
  [#5](https://github.com/topeomot2/project-tx-ind/pull/5) and impl PR
  [#6](https://github.com/topeomot2/project-tx-ind/pull/6): React pages,
  an API client, a session store, verification emails and CORS.
- **Faster password hashing in tests.**
  [#11](https://github.com/topeomot2/project-tx-ind/pull/11) is a good
  look at the red proof doing its job.
  [`red/fast-test-hashing.json`](red/fast-test-hashing.json) records
  requirement PWD-8 failing before the code existed. Along the way,
  `check:red` rejected a test that could never have failed, which is
  exactly what it's for.

The factory improves itself the same way, through PRs:
[#9](https://github.com/topeomot2/project-tx-ind/pull/9) added todos and
red proofs, [#10](https://github.com/topeomot2/project-tx-ind/pull/10)
added hooks on every edit, commit and push, and
[#12](https://github.com/topeomot2/project-tx-ind/pull/12) moved spec
approval onto GitHub issues. New features use that from now on.

## What it's built with

- **Monorepo:** pnpm workspaces and Turborepo, ESM. TypeScript runs
  directly in Node 26, with no build step.
- **API** ([`apps/api`](apps/api)): Hono, Zod, `postgres` and Nodemailer.
- **Web** ([`apps/web`](apps/web)): React 19 and Vite.
- **Shared contracts** ([`packages/contracts`](packages/contracts)): Zod
  schemas and types that both apps use.
- **Testing:** Vitest for unit tests, fast-check for property tests,
  Testcontainers with Postgres and Mailpit for integration tests,
  Playwright for end-to-end tests, and Stryker for mutation testing.
- **Tooling:** ESLint, Prettier, Lefthook and GitHub Actions.

## Running it

You'll need Node 26 (see [`.nvmrc`](.nvmrc)), pnpm, and Docker for the
integration and end-to-end tests.

```sh
pnpm install            # also sets up the git hooks
cp .env.example .env
pnpm check              # typecheck, lint, unit and property tests
pnpm test:integration   # against real Postgres and Mailpit (Docker)
pnpm test:e2e           # starts the services and apps, runs Playwright
pnpm services:up        # Postgres and Mailpit for local development
pnpm dev                # run the apps in watch mode
```

And the factory's own checks:

```sh
pnpm check:spec-ids     # every requirement has a test, and the other way round
pnpm check:locks        # this branch only changes what its kind of work may
pnpm check:todos        # no todo left, except on a draft spec PR
pnpm check:red          # the red proof holds
pnpm hooks:done         # everything "done" needs, the way CI runs it
pnpm test:mutation      # Stryker (slow)
```

## Where it's at

This is a working prototype that I run on my own, not a finished
product. A few things I know are still missing:

- When an existing requirement changes, rather than a new one being
  added, there's no special marker for it yet. That kind of change goes
  through one spec PR and my review.
- Mutation testing reports a score but doesn't fail the build.
- Some safeguards, such as keeping production password hashing at OWASP's
  recommended settings, are checked in review rather than by a test.

## License

[MIT](LICENSE). Notices for third-party text I adapted are in
[`LICENSES/`](LICENSES).
