# Project TX: an AI software factory for TypeScript applications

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
decide what gets built and approve it. From there, agents write the specs,
tests and code on GitHub Actions, a second, different model reviews the
work, and scripts check that everyone followed the process.

The product it builds is a small web app with user accounts, email
verification, log in and log out, change password, an About Me page,
light and dark themes, a menu of pages and a "Page not found" page. It's
deliberately ordinary.
The interesting part is everything around it.

## At a glance

Project TX is an experimental, spec-driven software factory for building
reliable software with AI coding agents. What it does today:

- **Human-approved requirements and typed contracts.** Every feature
  starts as a spec issue that I approve, with Zod contracts for its
  interfaces. A lint checks the issue's shape before I approve it.
- **Agents do the building.** Once I approve a spec, a planner, a tester
  and an implementer (Claude Opus 5.5) run on GitHub Actions under their
  own GitHub App identity, and open the PRs themselves.
- **Test-driven development, enforced by scripts.** Tests are written
  first, by a different agent from the one that writes the code, and CI
  checks that they were.
- **Evidence that tests failed before the code existed.** A committed
  "red proof" that CI re-runs.
- **Review by a different model.** GPT-6.2 Sol reviews every
  implementation PR in two parts: first against the spec, then as a code
  review for bugs and security holes. It sends the PR back for rework
  only for a blocker it is confident about.
- **Requirement-to-test traceability.** Every approved requirement has a
  test named with its ID, and every test points back to a requirement.
- **Protection for specs and existing tests.** Implementation work can't
  change specs or contracts, and can only add lines to test files. CI
  fails a PR that does otherwise.
- **Risky changes wait for me.** Owner review matches each PR against
  rules for databases, auth, secrets, dependencies, infrastructure, the
  factory's own rules, data and size. A PR that matches waits for my
  approval; everything else merges without me.
- **Agents merge, a script decides.** Once every check is green, a merge
  workflow with no model in it merges the impl PR into the spec branch,
  then the spec PR into `main`. A weekly digest lists what merged without
  me.
- **The same rules in three places.** Agent hooks, git hooks and CI all
  run one shared implementation of the rules.

The long-term goal is software development that can become more and more
autonomous without lowering engineering standards or losing human
accountability.

**See a complete feature lifecycle, built and merged by agents:** spec
issue [#54](https://github.com/topeomot2/project-tx-ind/issues/54), then
the planner's spec PR
[#57](https://github.com/topeomot2/project-tx-ind/pull/57), then the
tester and implementer's PR
[#61](https://github.com/topeomot2/project-tx-ind/pull/61) with its agent
review. The merge script merged both PRs; I didn't click merge on either.

## Results so far

Measured on `main` at
[`126387c`](https://github.com/topeomot2/project-tx-ind/commit/126387c)
(13 Dec 2026), from the CI logs unless noted.

| Metric                                 | Result                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Approved requirements                  | 275, every one with a test (`pnpm check:spec-ids`)                                                                                                                                                                                                                                                                                           |
| Automated tests                        | 413 in total: 172 unit and property tests for the product, 145 for the factory's own checks, 17 integration tests and 79 end-to-end tests                                                                                                                                                                                                    |
| Features delivered through the factory | 9, plus one change to an existing feature (PWD-8). The last 6 were planned, tested, coded and reviewed by agents, and the last 2 (Page not found, and deleting expired verification links) were also merged by the merge script                                                                                                              |
| PRs merged into `main`                 | 40                                                                                                                                                                                                                                                                                                                                           |
| Red proofs committed                   | 5: About Me (10 tests), change password (4), themes (5), migrations (1) and PWD-8 (1). The red proof covers unit and property tests only, so the menu and Page not found (end-to-end tests only) and deleting expired verification links (integration tests only) have none. The first two features were built before the red proof existed. |
| Mutation score (Stryker, nightly)      | contracts 92.0%, web 87.6%, checks 76.6%, api 49.3%. Measured on [13 Dec at `126387c`](https://github.com/topeomot2/project-tx-ind/actions/runs/49173625444), the last nightly run. Since phase 4, each PR must also reach 70% on the files it changes.                                                                                      |

The api's mutation score is low mostly because Stryker runs only the unit
and property tests. The Postgres store, the mailer and most HTTP routes
are covered by the integration and end-to-end tests, which Stryker doesn't
run, so their mutants count as uncovered. Of the mutants that unit tests
do reach, 79.8% are killed. Line coverage isn't measured yet.

## Contents

- [How I think about it](#how-i-think-about-it)
- [How a feature gets built](#how-a-feature-gets-built)
- [What keeps the agents honest](#what-keeps-the-agents-honest)
- [Trust model: what's enforced where](#trust-model-whats-enforced-where)
- [See it in action](#see-it-in-action)
- [What it's built with](#what-its-built-with)
- [Running it](#running-it)
- [Where it's at](#where-its-at)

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
(`tdd-contracts`, `write-specs`, `implement` and `review`), with credit
and licences in [`LICENSES/`](LICENSES). The factory's own contribution is
the enforcement layer: the locks, the red proof and the hooks described
below.

I did the same for code review. The `review` skill's code review step
takes Jesse Vincent's rule that **a spec's silence is not permission**
(where the spec says nothing, judge the code by what a reasonable user
would expect) and his bug checklist from
[`requesting-code-review`](https://github.com/obra/superpowers), the
security categories from Anthropic's
[`claude-code-security-review`](https://github.com/anthropics/claude-code-security-review),
and the bar for what counts as a blocker, and what to leave out, from
Anthropic's
[`code-review`](https://github.com/anthropics/claude-plugins-official)
plugin.

### Split the work into stages, each with its own gate

I divided the process the way I'd want a team to work. Specs are agreed
before anyone writes tests, tests are written and shown to fail before
anyone writes code, and the code is reviewed against the spec before it
merges. Each stage has clear inputs, clear outputs and its own checks, so
a mistake is caught at the stage that made it, not three steps later.

Each stage is now its own agent with a narrow job. The tester never
writes code, the implementer gets the tester's commits but not its
reasoning, and the reviewer is a different model from the one that wrote
the code, and reads it without any GitHub access. None of them can
approve their own work.

The reviewer doesn't have to come from a different vendor. A different
model from the same vendor works too, so which vendor to use is a choice.
I chose GPT-6.2 Sol here.

The goal is peace of mind. When I eventually go fully automatic, I want
the structure itself, not my constant attention, to be what keeps the
quality up. Today I approve every spec, and a script merges the rest
unless a rule says I should look first. The point is that once the
process is solid, those approvals become a quick look rather than a full
review.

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
    A["Spec issue<br/>(I add the<br/>approved label)"] --> B["Planner<br/>draft spec PR:<br/>specs, contracts,<br/>stubs, todos"]
    B --> C["Tester<br/>tests and<br/>red proof"]
    C --> D["Implementer<br/>code, then<br/>the impl PR"]
    D --> E["Agent review<br/>(GPT-6.2 Sol)"]
    E -- "changes requested" --> D
    E --> F["Merge workflow:<br/>impl into the spec<br/>branch, then the<br/>spec PR into main"]
```

It starts with a **spec issue** on GitHub
([template](.github/ISSUE_TEMPLATE/spec.md)) describing what must be true
and the data contracts involved. A lint
([`spec-lint.yml`](.github/workflows/spec-lint.yml)) comments on the issue
if it's missing something planning needs. We go back and forth on it
until I'm happy, and then I add the `approved` label. Only my label
counts: `pnpm spec:approved <n>` checks who added it, and the approval
workflow records a hash of the issue body at that moment. Later,
`pnpm check:spec-matches-issue` fails the spec PR if its requirements
drift from what I approved.

The label starts the agents
([`docs/rules/automation.md`](docs/rules/automation.md) has the details).
By default all of them run Claude Opus 5.5 in GitHub Actions (see
[Settings](#settings)), and act on GitHub as the `tp-tx-builder` app, not
as me.

1. **The planner** opens a **draft spec PR** on a `spec/<topic>` branch.
   It writes the spec into [`specs/`](specs), the Zod contracts, stubs
   that throw `NotImplemented`, and an `it.todo` (or `test.fixme` for
   Playwright) for every requirement, named by its ID, like `USER-1` or
   `THEME-6`. Nothing fails yet, so CI stays green. The PR says
   `Closes #<n>` for its spec issue, and `pnpm check:closes` fails CI if
   it doesn't.
2. When that PR is green, **the tester** turns every todo into a real
   test and runs `pnpm red:record`, which saves a **red proof** in
   [`red/`](red): a record that the new tests fail, and fail for the right
   reason (an assertion or the stub, not a typo). Nothing is pushed yet,
   because the tests fail on purpose.
3. **The implementer** starts in a fresh job with the tester's commits,
   not its reasoning, and writes code one requirement at a time until
   every check passes. Each commit names the IDs it turns green. The
   workflow then pushes `impl/<topic>` and opens the **impl PR** into the
   spec branch, described as `Part of #<n>`. In CI, `pnpm check:red` goes
   back to the proof's commit and re-runs the tests to make sure they
   really did fail before the code existed.
4. When the impl PR is green, **GPT-6.2 Sol reviews it**
   ([`review.yml`](.github/workflows/review.yml)) with the `review` skill,
   in two parts. First the spec: does each requirement have a real test,
   does the code do what the spec says for every valid input, and does
   anything special-case the test inputs. Then the code: bugs, unhandled
   failures, races and security holes (injection, auth, data exposure,
   XSS) that ordinary use or a realistic input would hit, including where
   the spec says nothing. Each finding has a category and a confidence
   score. Only a blocker fails the review, and the workflow counts a
   blocker below 0.8 confidence as a note. The `tp-tx-reviewer` app posts
   the review, grouped into spec and tests, code review, and what the
   reviewer set aside, plus an `Agent review` check. A failed review sends
   the blockers back to the implementer. After three reworks (by
   default), it hands over to me with a `needs-human` label.
5. Finally, **a script merges**
   ([`merge.yml`](.github/workflows/merge.yml)). When every required
   check is green on the impl PR (CI, Agent review, Owner review and the
   mutation floor), it merges it into the spec branch, marks the spec PR
   ready (CI runs again, and now not a single todo may be left), and
   merges that into `main`. Each merge names the commit the checks passed
   on, so anything pushed after the review stops it. Because of the
   `Closes #<n>` line, GitHub closes the spec issue at that moment. If
   Owner review flagged the PR, it waits for my approval first.

Whenever an agent stops before its stage is done, the workflow labels the
PR `needs-human` and links the run. A repository variable,
`FACTORY_ENABLED`, is the kill switch for every agent job.

### Settings

Every setting has a default, so nothing needs to be set. The full tables
are in [`docs/rules/automation.md`](docs/rules/automation.md#settings).

- **Gate settings** decide when work passes or stops, so they live in
  [`factory.json`](factory.json): `review.maxReworks` (3),
  `review.minBlockerConfidence` (0.8), `hooks.doneTries` (3),
  `digest.days` (7), `mutation.floor` (70) and `ownerReview.size` (40
  files, 1,500 lines). Changing one is a PR that Owner review holds for
  me, so an agent can't loosen a gate quietly.
- **Run settings** are optional repository variables, so I can try a new
  model without a PR: `FACTORY_<AGENT>_MODEL`, `_EFFORT`, `_MAX_TURNS`
  and `_TIMEOUT_MINUTES` for the planner, tester and implementer, and
  `FACTORY_REVIEWER_MODEL` and `FACTORY_REVIEWER_TIMEOUT_MINUTES` for the
  reviewer. An unset variable keeps today's default.

One rule I care about: no CI run is red on purpose. If CI is red,
something needs fixing.

## What keeps the agents honest

- **Locked paths.** Implementation work can read specs, contracts, E2E
  tests, the rules, CI config and the checks themselves. If it changes
  them, `pnpm check:locks` fails the PR. The list lives in
  [`factory.json`](factory.json). A branch not named `spec/` or `impl/`
  counts as implementation work too, and the check says how to rename it
  when a rule or spec change lands on the wrong branch.
- **Fill-only tests.** Implementation work may add lines to test files
  and shared fakes. If it changes or deletes a line that was already
  there, CI fails the PR. That stops the quiet weakening of a test to get
  it passing.
- **The red proof.** Tests written after the code, or tests that could
  never fail, get caught. Once the proof is recorded, the tests it covers
  are locked too.
- **No leftover todos.** `pnpm check:todos` allows todos only while the
  spec PR is a draft, so nothing merges with a requirement untested.
- **Every requirement has a test.** `pnpm check:spec-ids` checks that
  each approved requirement has a test with its ID, and that every test
  points back to a requirement.
- **The spec is what I approved.** `pnpm check:spec-matches-issue`
  compares the spec PR with the approved issue body.
- **A second opinion from another model.** The reviewer is a different
  model from the one that wrote the code, so it doesn't share its blind
  spots. It can come from the same vendor or another one; here it's
  GPT-6.2 Sol. It checks the spec and then reviews the code itself, and has to
  name the input or exploit that triggers each blocker. It reads a
  checkout with no GitHub token, and only the reviewer app can post its
  verdict.
- **Owner review.**
  [`owner-review.yml`](.github/workflows/owner-review.yml) matches every
  PR against the `ownerReview` rules in `factory.json`: migrations and
  SQL, auth code, secrets, dependencies, infrastructure, the factory's
  own rules and checks, destructive data changes, and PRs over 40 files
  or 1,500 lines. A match adds an `owner-review` label and a comment
  listing what matched, and the check fails until I approve the PR's
  latest commit. It ran in shadow mode through phase 3 so I could see
  whether it flagged the right things before it blocked anything.
- **Approval stays with me.** The agent hooks refuse to mark a spec
  approved, approve or merge a PR, skip hooks with `--no-verify`, or open
  a PR of the wrong shape, such as an impl PR aimed straight at `main`.
  The [trust model](#trust-model-whats-enforced-where) below covers what
  backs this up and where it stops.
- **Mutation testing.** Stryker runs nightly, and on each PR for the
  files it changes ([workflow](.github/workflows/mutation.yml)), to find
  tests that pass but wouldn't notice if the code changed. On a PR, each
  package must kill at least 70% of the mutants its unit and property
  tests reach in the changed files, or the check fails.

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
  agent finish until the checks pass. After three failed tries (`hooks.doneTries`) it stops
  and asks a human.
- **Any other agent** can call the `pnpm hooks:*` scripts directly, and
  the git hooks catch it anyway.

CI ([`ci.yml`](.github/workflows/ci.yml)) checks everything again on every
pull request, so skipping a hook locally doesn't get a change past CI.

Agents start from [`AGENTS.md`](AGENTS.md), which points them to the
rules in [`docs/rules/`](docs/rules), the [glossary](docs/GLOSSARY.md),
and five skills in [`.agents/skills/`](.agents/skills): `write-specs`,
`implement`, `review`, `tdd-contracts` and `codebase-design`.

## Trust model: what's enforced where

Local hooks aren't a security boundary. They run on the same machine as
the agent and are configured from files in the repo, so they give fast
feedback, not guarantees. Here's what each layer actually does.

| Layer                                                                   | What it does                                                                                                                                                                   | Its limits                                                                                        |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Agent hooks ([`.claude/settings.json`](.claude/settings.json))          | Stop rule-breaking edits and commands before they happen                                                                                                                       | Local, and only for agents that run them                                                          |
| Git hooks ([`lefthook.yml`](lefthook.yml))                              | Re-check the rules on every commit and push                                                                                                                                    | Local. `--no-verify` skips them (the agent hooks refuse that flag, but a person can still use it) |
| CI ([`ci.yml`](.github/workflows/ci.yml))                               | Runs every check and test on GitHub for every PR                                                                                                                               | Reports pass or fail. The rulesets and the merge script stop a red PR from merging                |
| Agent review ([`review.yml`](.github/workflows/review.yml))             | A second model checks the impl PR against the spec and reviews its code, and sends it back for rework on a confident blocker. A required check, set only by the reviewer app   | It's a model's judgement. The weekly digest is my after-the-fact look                             |
| Owner review ([`owner-review.yml`](.github/workflows/owner-review.yml)) | Flags risky PRs and fails until I approve them                                                                                                                                 | Only as good as its rules in `factory.json`                                                       |
| Mutation floor ([`mutation.yml`](.github/workflows/mutation.yml))       | Fails a PR whose changed files' unit tests kill under 70% of the mutants they reach                                                                                            | Doesn't count code only integration or E2E tests reach                                            |
| Merge script ([`merge.yml`](.github/workflows/merge.yml))               | Merges the builder's PRs at the exact commit whose checks all passed                                                                                                           | No judgement of its own: it trusts the checks                                                     |
| `main: checks` ruleset on GitHub                                        | No direct pushes, force pushes or deletion. Merges need seven green checks: Check, Locks, Integration tests, E2E tests, Agent review, Owner review and Stryker (changed files) | Nobody can bypass it, admins included                                                             |
| `main: review` ruleset on GitHub                                        | Merges need a PR                                                                                                                                                               | No bypass                                                                                         |
| My review                                                               | Approving specs, and approving PRs that Owner review flags                                                                                                                     | Only as good as my attention                                                                      |

Putting that together:

- **Prevented by GitHub:** pushing straight to `main`, rewriting its
  history, deleting it, or merging a PR whose checks aren't all green,
  including Agent review and Owner review. That holds for admins too.
- **Caught by CI on every PR:** implementation changing locked paths or
  existing test lines, missing or invalid red proofs, leftover todos,
  requirements without tests, a spec that drifted from its approved
  issue, a spec PR that doesn't close its issue, weak tests on the
  changed code, and failing tests.
- **Kept apart by identity:** the factory's agents act as the
  `tp-tx-builder` and `tp-tx-reviewer` GitHub Apps, which aren't
  approvers, so `pnpm spec:approved` and Owner review can tell their
  actions from mine. The builder app can't change workflows or repository
  settings, and only the reviewer app can set `Agent review`. Agents I
  run by hand in my own sessions still use my account, so for those the
  agent hooks are what stop them adding the `approved` label or merging,
  and I merge their PRs myself.
- **Up to me:** whether a spec is right, and approving whatever Owner
  review flags, which includes every change to the factory's own rules
  and checks. Everything else merges without me, and the weekly digest
  lists it.

## See it in action

Everything below went through the factory, so you can open the PRs and
read the commits, checks and review.

**Built and merged by agents (phase 4).** The end-to-end test of phase
4 was two features approved at the same time, one safe and one risky.

- **"Page not found" for an unknown address (the safe one).** Spec issue
  [#54](https://github.com/topeomot2/project-tx-ind/issues/54), spec PR
  [#57](https://github.com/topeomot2/project-tx-ind/pull/57) and impl PR
  [#61](https://github.com/topeomot2/project-tx-ind/pull/61). Nothing
  matched an Owner review rule, so once every check was green the merge
  script merged #61 into the spec branch and #57 into `main`, with no
  approval or click from me.
- **Deleting a user's expired verification links (the risky one).** Spec
  issue [#55](https://github.com/topeomot2/project-tx-ind/issues/55),
  spec PR [#56](https://github.com/topeomot2/project-tx-ind/pull/56) and
  impl PR [#59](https://github.com/topeomot2/project-tx-ind/pull/59). It
  adds a `delete from email_verifications`, so Owner review's `data` rule
  held both PRs until I approved them. The merge script merged each one
  right after my approval.

In both runs the implementer stopped once and I restarted it with the
`factory:build` label. The log didn't say why it stopped, so
[#58](https://github.com/topeomot2/project-tx-ind/pull/58) now writes
each agent's report, last messages and last commands to the job summary.

**Built by agents (phase 3).** Each of these started from a spec issue I
approved, and the planner, tester, implementer and reviewer did the rest.
Each run also turned up something in the factory to fix, which is the
point of running it.

- **Change password page.** Spec issue
  [#35](https://github.com/topeomot2/project-tx-ind/issues/35), spec PR
  [#36](https://github.com/topeomot2/project-tx-ind/pull/36) and impl PR
  [#37](https://github.com/topeomot2/project-tx-ind/pull/37), with a red
  proof for 4 tests
  ([`red/change-password-page.json`](red/change-password-page.json)). CI
  was green on the first push. GPT-6.2 Sol passed 10 of 11 requirements
  and pointed out that the field-message test would pass even if a
  message sat beside the wrong field. That led to stricter form
  accessibility tests in
  [#40](https://github.com/topeomot2/project-tx-ind/pull/40), which now
  check each message is its field's accessible description.
- **Light and dark themes, with a Theme dropdown on every page.** Spec
  issue [#41](https://github.com/topeomot2/project-tx-ind/issues/41),
  spec PR [#42](https://github.com/topeomot2/project-tx-ind/pull/42) and
  impl PR [#45](https://github.com/topeomot2/project-tx-ind/pull/45). The
  reviewer kept finding ways the contrast test could pass with invisible
  borders or faded text, and after three reworks handed it to me. I
  tightened the spec on the spec branch and it merged.
- **A menu of pages in the header.** Spec issue
  [#46](https://github.com/topeomot2/project-tx-ind/issues/46), spec PR
  [#47](https://github.com/topeomot2/project-tx-ind/pull/47) and impl PR
  [#50](https://github.com/topeomot2/project-tx-ind/pull/50). Its tests
  are all end-to-end, which the red proof doesn't cover, and the tester
  stage stalled waiting for a proof file it didn't need. Fixed in
  [#49](https://github.com/topeomot2/project-tx-ind/pull/49).
- **Table definitions moved into migrations.** Spec issue
  [#27](https://github.com/topeomot2/project-tx-ind/issues/27), spec PR
  [#29](https://github.com/topeomot2/project-tx-ind/pull/29) and impl PR
  [#31](https://github.com/topeomot2/project-tx-ind/pull/31). The first
  feature through the automated pipeline, and the first PR owner review
  flagged correctly (the `database` rule).

**Built with me driving the agents (phases 1 and 2).**

- **About Me page and Edit personal details.** Spec issue
  [#15](https://github.com/topeomot2/project-tx-ind/issues/15), spec PR
  [#16](https://github.com/topeomot2/project-tx-ind/pull/16) and impl PR
  [#17](https://github.com/topeomot2/project-tx-ind/pull/17), with a red
  proof for 10 new unit tests ([`red/about-me.json`](red/about-me.json)).
- **User accounts (register, log in, change password).** Spec PR
  [#3](https://github.com/topeomot2/project-tx-ind/pull/3), with impl PR
  [#2](https://github.com/topeomot2/project-tx-ind/pull/2) stacked on it.
  This was the first feature, and reviewing it showed me gaps in the
  process, which I fixed in
  [#4](https://github.com/topeomot2/project-tx-ind/pull/4).
- **The web app, with email verification, log in and log out.** Spec PR
  [#5](https://github.com/topeomot2/project-tx-ind/pull/5) and impl PR
  [#6](https://github.com/topeomot2/project-tx-ind/pull/6).
- **Faster password hashing in tests.**
  [#11](https://github.com/topeomot2/project-tx-ind/pull/11) is a good
  look at the red proof doing its job: along the way, `check:red`
  rejected a test that could never have failed.

The factory improves itself the same way, through PRs. Some of the recent
ones:
[#28](https://github.com/topeomot2/project-tx-ind/pull/28) added the
tester, implementer, agent review and owner review;
[#39](https://github.com/topeomot2/project-tx-ind/pull/39) stopped a
rework that changes nothing from finishing silently;
[#43](https://github.com/topeomot2/project-tx-ind/pull/43) lints spec
issues before approval and reads requirements at any heading level; and
[#49](https://github.com/topeomot2/project-tx-ind/pull/49) dropped the red
proof file requirement for features with only end-to-end tests. Phase 4
itself came in through
[#53](https://github.com/topeomot2/project-tx-ind/pull/53) (the merge
script, required checks, the mutation floor and the weekly digest), with
fixes in [#60](https://github.com/topeomot2/project-tx-ind/pull/60) (no
mutation score when no unit test reaches the changed files) and
[#62](https://github.com/topeomot2/project-tx-ind/pull/62) (an approval
re-runs the Owner review check the ruleset counts). Since then,
[#65](https://github.com/topeomot2/project-tx-ind/pull/65) added the code
review step and the blocker bar to the agent review, and
[#69](https://github.com/topeomot2/project-tx-ind/pull/69) made the locks
check explain how to fix a rule change made on the wrong branch, and
[#66](https://github.com/topeomot2/project-tx-ind/pull/66) moved the gate
settings into `factory.json` and the run settings into repository
variables.

## What it's built with

- **Monorepo:** pnpm workspaces and Turborepo, ESM. TypeScript runs
  directly in Node 26, with no build step.
- **API** ([`apps/api`](apps/api)): Hono, Zod, `postgres` with SQL
  migrations, and Nodemailer.
- **Web** ([`apps/web`](apps/web)): React 19 and Vite.
- **Shared contracts** ([`packages/contracts`](packages/contracts)): Zod
  schemas and types that both apps use.
- **Testing:** Vitest for unit tests, fast-check for property tests,
  Testcontainers with Postgres and Mailpit for integration tests,
  Playwright for end-to-end tests, and Stryker for mutation testing.
- **Agents:** by default, Claude Opus 5.5 through the Claude Code GitHub
  Action for planning, tests and code, and GPT-6.2 Sol through the OpenAI
  Codex GitHub Action for review. Repository variables change the models.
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

Once `pnpm dev` is running:

- Web app: http://localhost:5173
- API: http://localhost:3000 (try `GET /health` or `GET /ready`)
- Mailpit inbox, where verification emails land: http://localhost:8025

And the factory's own checks:

```sh
pnpm check:spec-ids     # every requirement has a test, and the other way round
pnpm check:locks        # this branch only changes what its kind of work may
pnpm check:todos        # no todo left, except on a draft spec PR
pnpm check:red          # the red proof holds
pnpm check:owner-review # which owner review rules this branch matches
pnpm merge:decide <pr>  # would the merge script merge this PR now
pnpm hooks:done         # everything "done" needs, the way CI runs it
pnpm test:mutation      # Stryker (slow)
```

## Where it's at

This is a working prototype that I run on my own, not a finished
product. I'm rolling out automation in phases:

- **Earlier phases (done):** the rules, checks and hooks, then agents
  under their own GitHub identities and planning that starts on my
  `approved` label.
- **Phase 3 (live):** agents write the specs, tests and code, and
  GPT-6.2 Sol reviews it. Six features have gone through. Every one
  needed my help at some point, mostly because the run found a gap in the
  factory, which I then fixed. The goal I'm still working towards is two
  features that go through with no help from me.
- **Phase 4 (live):** a script merges the factory's PRs once every check
  passes. Agent review, Owner review and a 70% mutation floor are
  required checks, there's no admin bypass, and a weekly digest tells me
  what merged without me
  ([#52](https://github.com/topeomot2/project-tx-ind/issues/52)). Its
  end-to-end test passed: the safe feature merged with no clicks, and the
  risky one waited for my approval (see
  [See it in action](#see-it-in-action)).

A few other things I know are still missing:

- When an existing requirement changes, rather than a new one being
  added, there's no special marker for it yet. That kind of change goes
  through one spec PR and my review.
- Mutation testing doesn't run the integration or end-to-end tests yet,
  so the floor only counts code that unit and property tests reach.
- The red proof covers unit and property tests only, so a feature with
  only end-to-end tests has no proof that they failed first.
- A flagged feature needs my approval twice, once on the impl PR and
  once on the spec PR, because the second merge is a new commit.
- Some safeguards, such as keeping production password hashing at OWASP's
  recommended settings, are checked in review rather than by a test.
- The code review step is new, and no feature has gone through it yet.

## License

[MIT](LICENSE). Notices for third-party text I adapted are in
[`LICENSES/`](LICENSES).
