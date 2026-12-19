# @repo/run-env

The ports and URLs one run of the apps and their E2E tests uses, built by
one typed constructor so the api, the web app and the tests always agree.
Several runs can share one machine, each with its own `RunEnv`.

```ts
const run = await allocateRunEnv(); // two free ports
// or: createRunEnv({ apiPort: 4100, webPort: 4200 })
// run.apiUrl              -> http://localhost:4100
// run.webUrl              -> http://localhost:4200
// run.corsOrigin          -> http://localhost:4200   (api WEB_ORIGINS)
// run.verificationBaseUrl -> http://localhost:4200   (api WEB_URL)

apiProcessEnv(run); // { PORT, WEB_URL, WEB_ORIGINS }  for the api process
webProcessEnv(run); // { PORT, VITE_API_URL }          for the web app
testProcessEnv(run); // { E2E_API_URL, E2E_WEB_URL }   for Playwright
runEnvFromProcessEnv(process.env); // reads testProcessEnv back
```

Pass these to each child process explicitly; do not rely on a `.env`
file. `tests/e2e/scripts/run.ts` builds the run, and
`tests/e2e/playwright.config.ts` reads it back and starts the apps with it.

Two runs in the same checkout would still share `apps/web/dist` and
Playwright's output folders, so give each run its own worktree.
