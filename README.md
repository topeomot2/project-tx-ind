# Project TX: a software factory for AI coding agents

[![CI](https://github.com/topeomot2/project-tx-ind/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/topeomot2/project-tx-ind/actions/workflows/ci.yml)
[![Mutation testing](https://github.com/topeomot2/project-tx-ind/actions/workflows/mutation.yml/badge.svg)](https://github.com/topeomot2/project-tx-ind/actions/workflows/mutation.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

I don't need convincing that AI can write code. It clearly can. What I
wanted to find out, as a senior engineer, was what it takes to make that
code **reliable**: reliable enough that I could one day let agents run on
their own and still sleep well after a deploy.

My answer is that the model is the easy part. The work is in two things
around it:

1. **Structure** that guides the agent to the right result efficiently,
   instead of letting it wander.
2. **Verification** that checks the output, so I'm not relying on the
   agent's word that it's done.

Most of the time on this project went into those two things. This repo is
the result: a TypeScript monorepo set up as a small software factory. I
decide what gets built, agents write the specs, tests and code, and
scripts check that they followed the process.

The product it builds is a small web app with user accounts, email
verification, log in and log out, and an About Me page. It's deliberately ordinary. The
interesting part is everything around it.

## How I think about it

### Keep the surface area small: one language per factory

A factory that tries to handle every language and every stack ends up
with vague rules that are hard to check. So I shrank the scope as far as
I sensibly could, and the smallest unit that still makes sense is a
single language. Every language has its own tooling, its own idioms and
its own idea of what good code looks like, and a factory should lean into
those instead of papering over them.

This one is built for TypeScript and nothing else. That lets it use the
tools TypeScript developers already trust as guardrails. Strict-mode
TypeScript gives the agent fast, cheap feedback before a test even runs.
Zod schemas are the contracts between modules and apps. Vitest,
fast-check, Playwright and Stryker cover the different levels of
testing. pnpm and Turborepo keep the monorepo fast. A factory for Go or
Python would look different, and it should.

### TDD, without reinventing it

I believe in test-driven development because it forces discipline: you
say what the code must do before you write it, and you prove the test can
fail. That discipline matters even more for an agent than for a person.

I didn't invent my own version. I studied three open-source TDD skills
written for AI agents, compared them point by point, and kept the parts
that fit:

- **Matt Pocock's [`tdd`](https://github.com/mattpocock/skills)** for
  what makes a test worth keeping: test behaviour through public
  interfaces, take expected values from an independent source, and mock
  only at system boundaries.
- **Jesse Vincent's
  [`test-driven-development`](https://github.com/obra/superpowers)** for
  keeping an agent honest: watch every test fail for the right reason
  first, and catch the excuses agents make for skipping that step.
- **NarAI Labs'
  [`claude-agentic-tdd`](https://github.com/narailabs/claude-agentic-tdd)**,
  built for Claude Code, for its central idea: don't trust the agent to
  report red and green, check them with scripts. It also gave me the
  separation between the agent that writes tests and the agent that
  writes code.

Together they became the skills in [`.agents/skills/`](.agents/skills)
(`tdd-contracts`, `write-specs` and `implement`), with credit and licences
in [`LICENSES/`](LICENSES). The factory's own contribution is the
enforcement layer: the locks, the red proof and the hooks described
below.

### Split the work into stages, each with its own gate

I divided the process the way I'd want a team to work. Specs are agreed
before anyone writes tests, tests are written and shown to fail before
anyone writes code, and a human signs off at each gate. Each stage has
clear inputs, clear outputs and its own checks, so a mistake is caught at
the stage that made it, not three steps later.

The goal is peace of mind. When I eventually go fully automatic, I want
the structure itself, not my constant attention, to be what keeps the
quality up. Today I still approve every spec and every merge. The point is
that once the process is solid, those approvals become a quick look
rather than a full review.

### Rules live in code, not in prompts

Left alone, agents tend to write the code first and the tests after, so
the tests only confirm what the code already does. When a test fails,
they sometimes "fix" it by changing the test or even the spec. Asking
nicely in a prompt doesn't stop this reliably. So every rule that a
script can check is checked three times: while the agent edits, when it
commits, and again in CI.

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

- **About Me page and Edit personal details.** The cleanest run of the
  whole flow. It started as spec issue
  [#15](https://github.com/topeomot2/project-tx-ind/issues/15), which I
  approved with the `approved` label. Draft spec PR
  [#16](https://github.com/topeomot2/project-tx-ind/pull/16) added the
  spec ([`specs/product/about-me.md`](specs/product/about-me.md)), the
  contracts and a todo per requirement. Impl PR
  [#17](https://github.com/topeomot2/project-tx-ind/pull/17) filled the
  todos, recorded a red proof for 10 new unit tests
  ([`red/about-me.json`](red/about-me.json)), and then added the api
  routes and web pages. I merged #17 into the spec branch, marked #16
  ready and merged it into `main`.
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
approval onto GitHub issues, which About Me was the first feature to use.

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
