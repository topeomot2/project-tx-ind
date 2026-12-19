# Factory v2 skills

The skills the Factory v2 orchestrator (`packages/orchestrator`) loads for
its agent roles. They live here, beside the v1 skills in `.agents/skills/`,
because the v1 workflows read `.agents/skills/implement` and
`.agents/skills/review` from `main` and keep running until cutover.

| Role                 | Skill              | Structured output                     | Model (`factory.json`)      |
| -------------------- | ------------------ | ------------------------------------- | --------------------------- |
| Planner A, Planner B | `skills/plan`      | `skills/plan/planner.schema.json`     | two different models        |
| Judge                | `skills/plan`      | `skills/plan/judge.schema.json`       | the reviewer's model        |
| Implementer          | `skills/implement` | `skills/implement/output.schema.json` | not the reviewer's model    |
| Reviewer             | `skills/review`    | `skills/review/output.schema.json`    | not the implementer's model |

The implementer also reads `.agents/skills/tdd-contracts` and
`.agents/skills/codebase-design`, which both versions share.

`runAgent` passes the skill's body (without front matter) as the prompt,
names the role and the task's inputs (issue, plan path, base commit,
findings), and passes the schema as the structured output format. Agents
return JSON only; the orchestrator does every GitHub step.

## At cutover

The cutover PR moves these into `.agents/skills/`: `plan` is added,
`implement` and `review` replace the v1 files, and `write-specs` and
`review/output.schema.json` (v1) are removed. `tdd-contracts` then drops
its todo and red-proof sections.
