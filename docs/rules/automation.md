# Automation

What the factory does by itself once the owner approves a spec, and how to
stop it. The plan rolls this out in phases; this file describes what is
live.

## Identities

Agents act on GitHub as two GitHub Apps (`factory.json` "agents"), never
as the owner:

- `tp-tx-builder` pushes branches, opens PRs, sets labels and posts the
  approval record.
- `tp-tx-reviewer` reviews PRs.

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

## Labels

| Label             | Set by         | Means                                             |
| ----------------- | -------------- | ------------------------------------------------- |
| `spec`            | issue template | A spec issue                                      |
| `approved`        | the owner only | The owner approved the spec                       |
| `factory:planned` | the planner    | The draft spec PR is open                         |
| `needs-human`     | any agent      | An agent stopped and needs the owner; it says why |

## Kill switch

Set the repository variable `FACTORY_ENABLED` to `false` (Settings →
Secrets and variables → Actions → Variables). Agent jobs stop at their
first step. The approval record still runs, because the check depends on
it.

## Smoke test

Actions → Factory smoke test → Run workflow, with an issue number. The
builder app comments on that issue and the reviewer app reads the repo. A
green run means both apps and their secrets work.
