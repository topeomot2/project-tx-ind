import { defineConfig, devices } from "@playwright/test";
import {
  apiProcessEnv,
  runEnvFromProcessEnv,
  webProcessEnv,
} from "@repo/run-env";

const isCI = Boolean(process.env["CI"]);
// This run's ports and URLs. scripts/run.ts picks free ports for each run
// and passes them as E2E_API_URL and E2E_WEB_URL; with neither set, the
// ports of `pnpm dev` (3000 and 5173) are used.
const run = runEnvFromProcessEnv(process.env);
// Reuse a server already listening only for the default run (a developer's
// `pnpm dev`). A run with its own ports always starts its own apps, so it
// never talks to another run's.
const reuseExistingServer = !isCI && process.env["E2E_API_URL"] === undefined;

/**
 * End-to-end tests: the product spec, checked against the running system.
 * They talk to apps only through their interface (HTTP, browser).
 */
export default defineConfig({
  testDir: "./src",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: run.apiUrl,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Start every app the tests need, each with this run's settings passed
  // explicitly (PORT, WEB_URL, WEB_ORIGINS, VITE_API_URL).
  webServer: [
    {
      command: "pnpm --filter @repo/api start",
      // Ready, not just alive: the api can reach its database.
      url: `${run.apiUrl}/ready`,
      reuseExistingServer,
      // Verification links point at the web app, which may call the api.
      env: apiProcessEnv(run),
    },
    {
      // Builds the web app against the api above, on another origin
      // (specs/product/web-access.md), then serves it.
      command: "pnpm --filter @repo/web start",
      url: run.webUrl,
      reuseExistingServer,
      env: webProcessEnv(run),
    },
  ],
});
