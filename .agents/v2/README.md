# Factory skills

The skills the factory (`packages/orchestrator`) loads for its agent
roles. v1's skills (`write-specs`, `implement`, `review`) were removed at
the cutover (#78); the two shared ones stay in `.agents/skills/`.

| Role        | Skill              | Structured output                     | Model (`factory.json`)                 |
| ----------- | ------------------ | ------------------------------------- | -------------------------------------- |
| Planner     | `skills/plan`      | `skills/plan/output.schema.json`      | Claude (Opus)                          |
| Critic      | `skills/critique`  | `skills/critique/output.schema.json`  | not the planner's model (GPT by Codex) |
| Implementer | `skills/implement` | `skills/implement/output.schema.json` | not the reviewer's model               |
| Reviewer    | `skills/review`    | `skills/review/output.schema.json`    | not the implementer's model            |

`skills/plan/LESSONS.md` holds what reviews caught that earlier plans
missed. The planner and the critic read it. The orchestrator logs every
critic finding and reviewer blocker to `findings.jsonl` in its state
folder; the owner promotes general ones into `LESSONS.md` through a
`spec/` PR.

Every role also reads `.agents/skills/tdd-contracts` and
`.agents/skills/codebase-design`.

`runAgent` passes the skill's body (without front matter) as the prompt,
names the role and the task's inputs (issue, plan path, base commit,
findings), and passes the schema as the structured output format. Agents
return JSON only; the orchestrator does every GitHub step.
