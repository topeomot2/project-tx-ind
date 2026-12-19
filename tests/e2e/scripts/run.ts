// Starts the services, runs Playwright against them, then removes them.
// Extra arguments go to Playwright: pnpm test:e2e -- --grep HEALTH
//
// Each run gets its own ports and URLs (@repo/run-env), so several runs can
// share one machine. A caller that chose them already (the factory) sets
// E2E_API_URL and E2E_WEB_URL; otherwise two free ports are picked here.
import { spawn } from "node:child_process";
import {
  allocateRunEnv,
  runEnvFromProcessEnv,
  testProcessEnv,
} from "@repo/run-env";
import { startServices } from "@repo/services";

const chosen =
  process.env["E2E_API_URL"] !== undefined ||
  process.env["E2E_WEB_URL"] !== undefined;
const run = chosen ? runEnvFromProcessEnv(process.env) : await allocateRunEnv();
console.log(`E2E run: api ${run.apiUrl}, web ${run.webUrl}`);

const services = await startServices();

const playwright = spawn("playwright", ["test", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: {
    ...process.env,
    ...testProcessEnv(run),
    DATABASE_URL: services.databaseUrl,
    SMTP_URL: services.smtpUrl,
    MAILPIT_URL: services.mailpitUrl,
    // Test-only signing key; the api needs one to start (API-10).
    JWT_SECRET:
      process.env["JWT_SECRET"] ?? "e2e-only-secret-not-for-production-use",
  },
});

const exitCode = await new Promise<number>((resolve) => {
  playwright.on("exit", (code) => {
    resolve(code ?? 1);
  });
});

await services.stop();
process.exitCode = exitCode;
