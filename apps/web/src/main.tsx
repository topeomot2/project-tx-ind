import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { createApiClient } from "./client.ts";
import { createSessionStore } from "./session.ts";
import { createThemeStore, resolveTheme } from "./theme.ts";
import "./styles.css";

// specs/modules/web.md: the api's base URL is set at build time.
const apiUrl = (
  (import.meta.env["VITE_API_URL"] as string | undefined) ??
  "http://localhost:3000"
).replace(/\/+$/, "");

const client = createApiClient({
  baseUrl: apiUrl,
  fetch: (input, init) => fetch(input, init),
});
const session = createSessionStore({
  storage: localStorage,
  now: () => new Date(),
});

// specs/product/theme.md: apply the kept theme before React renders, and
// follow the system setting as it changes. Before this runs, CSS alone
// follows the system setting.
const theme = createThemeStore({ storage: localStorage });
const systemPrefersDark = matchMedia("(prefers-color-scheme: dark)");
let themeChoice = theme.choice();
function applyTheme() {
  document.documentElement.dataset["theme"] = resolveTheme(
    themeChoice,
    systemPrefersDark.matches,
  );
}
applyTheme();
systemPrefersDark.addEventListener("change", applyTheme);

const root = document.getElementById("root");
if (root === null) {
  throw new Error("index.html has no #root");
}
createRoot(root).render(
  <StrictMode>
    <App
      client={client}
      session={session}
      themeChoice={themeChoice}
      onThemeChoice={(choice) => {
        themeChoice = choice;
        theme.choose(choice);
        applyTheme();
      }}
    />
  </StrictMode>,
);
