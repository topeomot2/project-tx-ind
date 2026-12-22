# Project TX: a TypeScript software factory

Project TX is an experiment in building software with AI agents. I describe what I want in a GitHub issue and approve it. Agents then plan it, write the tests and code, review the work, and open a pull request.

AI can already write code. The question here is what has to surround it before I can rely on that code. The aim is a factory that needs less and less of my attention without lowering the engineering standard.

It only builds TypeScript. Keeping to one language means the factory can lean on that language's own tools to check the work.

## How it works

1. **Spec:** I write an issue that says what must be true, and approve it.
2. **Plan:** a planner turns the issue into requirements, typed contracts and a plan. A critic using a different model looks for problems before any code is written.
3. **Build:** an implementer writes the tests and the code, one requirement at a time.
4. **Review:** a reviewer, also on a different model from the implementer, checks the result and sends it back if something is wrong.
5. **Ship:** the factory opens a pull request. By default, I merge it.

Ordinary TypeScript code runs these steps, so an agent can't skip one.

## What keeps it reliable

- Every approved requirement has a test that carries its ID.
- The implementer can't change the specs or contracts it is building to.
- Mutation testing checks that the tests catch broken code.
- Scripts and CI decide whether a check passed, not the agents.
- Risky changes, such as auth, database or dependencies, always wait for my approval.

## What's in the repo

- `apps/`: the product the factory builds, a small web app with user accounts
- `specs/`: the approved requirements
- `packages/contracts/`: the shared Zod schemas
- `packages/orchestrator/`: the factory itself
- `packages/checks/`: the rules, as code
- `.agents/`: the instructions each agent follows

[AGENTS.md](AGENTS.md) has the full rules.

## Running it

You need Node 26, pnpm and Docker.

```sh
pnpm install
cp .env.example .env   # then set JWT_SECRET, see below
pnpm services:up       # Postgres and Mailpit
pnpm dev               # the web app and API
pnpm check             # types, lint, unit and property tests
```

The API won't start until `JWT_SECRET` in `.env` has a value of at least 32 characters. `openssl rand -hex 32` prints one you can paste in.

With `pnpm dev` running, open the web app at http://localhost:5173. Verification emails arrive in Mailpit at http://localhost:8025.

## Status

This is a working prototype, and it will continue to be improved.

## License

[MIT](LICENSE). Notices for third-party text I adapted are in [LICENSES/](LICENSES).
