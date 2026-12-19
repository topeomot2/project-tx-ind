import { createServer, type Server } from "node:net";

/**
 * The ports and URLs one run of the apps and their E2E tests uses. Several
 * runs can share one machine as long as each has its own `RunEnv`.
 */
export interface RunEnv {
  /** Where the api listens (its `PORT`). */
  readonly apiPort: number;
  /** Where the web app is served (its `PORT`). */
  readonly webPort: number;
  /** The api's base URL, as the web app and the tests call it. */
  readonly apiUrl: string;
  /** The web app's base URL, as the tests open it. */
  readonly webUrl: string;
  /** The one origin the api allows by CORS: the web app's. */
  readonly corsOrigin: string;
  /** The base of the links in verification emails: the web app. */
  readonly verificationBaseUrl: string;
}

/** The ports a developer's `pnpm dev` uses, and the defaults below. */
export const DEFAULT_PORTS = { api: 3000, web: 5173 } as const;

/**
 * Builds a run's environment from its two ports. Every other value is
 * derived, so the api, the web app and the tests always agree.
 *
 * Throws if a port is not a whole number from 1 to 65535, or if both apps
 * would get the same port.
 */
export function createRunEnv({
  apiPort,
  webPort,
  host = "localhost",
}: {
  apiPort: number;
  webPort: number;
  host?: string;
}): RunEnv {
  checkPort("apiPort", apiPort);
  checkPort("webPort", webPort);
  if (apiPort === webPort) {
    throw new Error(
      `apiPort and webPort must differ (both ${String(apiPort)})`,
    );
  }
  const apiUrl = `http://${host}:${String(apiPort)}`;
  const webUrl = `http://${host}:${String(webPort)}`;
  return Object.freeze({
    apiPort,
    webPort,
    apiUrl,
    webUrl,
    corsOrigin: webUrl,
    verificationBaseUrl: webUrl,
  });
}

/**
 * Builds a run's environment on two ports nobody is listening on now. Both
 * are held open together while choosing, so they always differ. Another
 * process could still take one before the app binds it; the app then fails
 * to start (`strictPort`, `EADDRINUSE`) rather than serve the wrong run.
 */
export async function allocateRunEnv(host = "localhost"): Promise<RunEnv> {
  const servers = [await listenOnFreePort(), await listenOnFreePort()];
  const [apiPort = 0, webPort = 0] = servers.map(portOf);
  await Promise.all(servers.map(close));
  return createRunEnv({ apiPort, webPort, host });
}

/** The variables the api process needs for this run (`apps/api/src/env.ts`). */
export function apiProcessEnv(run: RunEnv): Record<string, string> {
  return {
    PORT: String(run.apiPort),
    WEB_URL: run.verificationBaseUrl,
    WEB_ORIGINS: run.corsOrigin,
  };
}

/** The variables the web app's build and server need for this run. */
export function webProcessEnv(run: RunEnv): Record<string, string> {
  return {
    PORT: String(run.webPort),
    VITE_API_URL: run.apiUrl,
  };
}

/** The variables that tell Playwright and the E2E tests which run to use. */
export function testProcessEnv(run: RunEnv): Record<string, string> {
  return {
    E2E_API_URL: run.apiUrl,
    E2E_WEB_URL: run.webUrl,
  };
}

/**
 * Reads back the run that `testProcessEnv` described. With neither
 * variable set, it is the default run on ports 3000 and 5173, the ports of
 * `pnpm dev`. Throws if only one is set, or if they do not describe a run
 * `createRunEnv` could build.
 */
export function runEnvFromProcessEnv(
  source: Record<string, string | undefined>,
): RunEnv {
  const api = source["E2E_API_URL"];
  const web = source["E2E_WEB_URL"];
  if (api === undefined && web === undefined) {
    return createRunEnv({
      apiPort: DEFAULT_PORTS.api,
      webPort: DEFAULT_PORTS.web,
    });
  }
  if (api === undefined || web === undefined) {
    throw new Error("Set both E2E_API_URL and E2E_WEB_URL, or neither");
  }
  const apiUrl = parseRunUrl("E2E_API_URL", api);
  const webUrl = parseRunUrl("E2E_WEB_URL", web);
  if (apiUrl.hostname !== webUrl.hostname) {
    throw new Error(
      `E2E_API_URL and E2E_WEB_URL must use the same host (${apiUrl.hostname}, ${webUrl.hostname})`,
    );
  }
  return createRunEnv({
    apiPort: Number(apiUrl.port),
    webPort: Number(webUrl.port),
    host: apiUrl.hostname,
  });
}

function checkPort(name: string, port: number): void {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(
      `${name} must be a whole number from 1 to 65535, not ${String(port)}`,
    );
  }
}

function parseRunUrl(name: string, value: string): URL {
  const url = URL.parse(value);
  if (url?.protocol !== "http:" || url.port === "" || url.pathname !== "/") {
    throw new Error(
      `${name} must look like http://localhost:3000, not "${value}"`,
    );
  }
  return url;
}

function listenOnFreePort(): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    // No host: listen on every address, IPv4 and IPv6, so the port is free
    // whichever one "localhost" resolves to.
    server.listen(0, () => {
      resolve(server);
    });
  });
}

function portOf(server: Server): number {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Expected a TCP server");
  }
  return address.port;
}

function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error === undefined) {
        resolve();
      } else {
        reject(error);
      }
    });
  });
}
