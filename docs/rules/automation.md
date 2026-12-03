# Automation

What the factory does by itself once the owner approves a spec, and how to
stop it. The plan rolls this out in phases; this file describes what is
live.

## Identities

Agents act on GitHub as two GitHub Apps (`factory.json` "agents"), never
as the owner:

- `tp-tx-builder` pushes branches, opens PRs, sets labels and posts the
  approval record.
- `tp-tx-reviewer` reviews impl PRs and reports the `Agent review` check.

Models: the planner, tester and implementer run Claude Opus 5.5 at medium
effort (Claude Code GitHub Action). The reviewer runs GPT-6.2 Sol (OpenAI
Codex GitHub Action, `OPENAI_API_KEY`), a different model from the one
that wrote the code.

## Approving a spec

1. The owner adds `approved` to a `spec` issue.
2. `.github/workflows/approval.yml` checks the label came from an approver
   (`pnpm spec:approved`), then posts a comment as the builder app:
   `approved-body: sha256:<hash>`, the hash of the issue body at that
   moment (`pnpm spec:record`).
3. If `FACTORY_ENABLED` is `true`, the planner runs the `write-specs`
   skill and opens the draft spec PR.

`pnpm check:spec-matches-issue` then fails a spec PR if its requirements
or contracts differ from the issue, or if the issue body changed after the
record. To change an approved issue, edit it, then remove and add the
`approved` label: that records the new body.

## Building a spec

When CI is green on the planner's draft spec PR,
`.github/workflows/build.yml` runs two agents, each in its own job:

1. **Tester**: makes `impl/<topic>` from `spec/<topic>` and runs the
   `implement` skill's `tests` stage: every todo becomes a real test, and
   the red proof is committed. The workflow checks the proof holds
   (`pnpm check:red`) and hands the commits on as a git bundle, never the
   agent's reasoning. Nothing is pushed yet, because the new tests fail on
   purpose and no CI run is red on purpose.
2. **Implementer**: runs the `code` stage on those commits until
   `pnpm hooks:done` passes. The workflow then pushes `impl/<topic>` and
   opens the impl PR into `spec/<topic>` (`Part of #<n>`), as the builder
   app.

The agents commit; only the workflow pushes, opens PRs and sets labels.
If an agent stops before its stage is done, the workflow labels the PR
`needs-human` and comments with the run.

## Reviewing an impl PR

When CI is green on an impl PR, `.github/workflows/review.yml` has
GPT-6.2 Sol review it with the `review` skill: each requirement has a
real test, the code does what the spec says for every valid input, and
nothing special-cases test inputs. The model reads a checkout of the PR
with no GitHub token. The reviewer app then posts a PR review and the
`Agent review` check (success or failure, with the reasons).

On a failure it adds `changes-requested`, and the implementer runs again
with the review's findings. After 3 reworks the next failure adds
`needs-human` instead. The reviewer may add `owner-review` (to the impl
and spec PRs) when the owner should look; it never removes it.

To rerun by hand: remove `needs-human`, then add `factory:build` to the
spec PR (tester and implementer, when no `impl/<topic>` exists yet) or to
the impl PR (implementer only).

## Owner review (shadow mode)

`.github/workflows/owner-review.yml` runs `pnpm check:owner-review` on
every PR and review. It matches the PR against `ownerReview` in
`factory.json`:

| Rule           | Matches                                                                  |
| -------------- | ------------------------------------------------------------------------ |
| `database`     | `apps/*/migrations/**`, `*.sql`, or an added `create/alter/drop table`   |
| `auth`         | password, accounts, verification and web session modules and their specs |
| `secrets`      | `.env` files, keys, or an added line that looks like a private key/token |
| `dependencies` | any `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.nvmrc`    |
| `infra`        | `.github/`, `.claude/`, `compose.yaml`, Dockerfiles, `factory.json`, ... |
| `data`         | seeds and backfills, or an added `delete from`, `truncate table`, `drop` |
| `size`         | more than 40 files or 1,500 changed lines                                |
| `label`        | an `owner-review` label on the PR or on the spec issue it names          |

When one matches, the workflow adds `owner-review` to the PR and keeps one
comment listing what matched. It never fails because of a match and is
not a required check: phase 4 makes it wait for the owner's approval.
Change the rules in `factory.json`.

## Mutation score

`.github/workflows/mutation.yml` also runs on every PR, mutating only the
changed files each package's `stryker.config.js` covers
(`pnpm mutation:targets`). The scores are in the job summary. Report-only
for now.

## Labels

| Label               | Set by             | Means                                              |
| ------------------- | ------------------ | -------------------------------------------------- |
| `spec`              | issue template     | A spec issue                                       |
| `approved`          | the owner only     | The owner approved the spec                        |
| `factory:planned`   | the planner        | The draft spec PR is open                          |
| `factory:building`  | the tester         | Tests and code are being written for this spec PR  |
| `factory:build`     | the owner          | Start (or rerun) the tester or implementer by hand |
| `changes-requested` | the reviewer       | The review failed; the implementer runs again      |
| `owner-review`      | anyone, or a check | The owner should review this before it merges      |
| `needs-human`       | any agent          | An agent stopped and needs the owner; it says why  |

## Kill switch

Set the repository variable `FACTORY_ENABLED` to `false` (Settings →
Secrets and variables → Actions → Variables). Agent jobs stop at their
first step. The approval record still runs, because the check depends on
it.

## Smoke test

Actions → Factory smoke test → Run workflow, with an issue number. The
builder app comments on that issue and the reviewer app reads the repo. A
green run means both apps and their secrets work.
