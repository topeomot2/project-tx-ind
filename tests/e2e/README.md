# @repo/e2e

End-to-end tests with Playwright. Each test checks one requirement from a
product spec in `specs/product/`, against the running apps, and its name
starts with the requirement ID (e.g. `HEALTH-1: ...`).

- Tests live in `src/` and are named `*.spec.ts`.
- They use only an app's interface (HTTP or browser), never
  its internal modules. Shared shapes come from `@repo/contracts`.
- Run with `pnpm test:e2e` from the root. It starts the services from
  `compose.yaml` in throwaway containers (needs Docker), then the apps,
  then Playwright. Each run picks two free ports for the api and the web
  app (`@repo/run-env`), so two runs can go at once on one machine, each
  from its own worktree. To choose the ports, set both `E2E_API_URL` and
  `E2E_WEB_URL` (for example `http://localhost:4100` and
  `http://localhost:4200`). Running `playwright test` directly uses 3000
  and 5173 and reuses a running `pnpm dev`. First run on a machine:
  `pnpm --filter @repo/e2e exec playwright install chromium`.
