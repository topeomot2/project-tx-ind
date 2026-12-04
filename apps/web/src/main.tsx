import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { createApiClient } from "./client.ts";
import { createSessionStore } from "./session.ts";
import { createThemeStore } from "./theme.ts";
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

// specs/product/theme.md: CSS alone (prefers-color-scheme) shows the
// "System" theme and follows it as it changes. A chosen theme is applied
// as data-theme before React renders; "System" clears it.
const theme = createThemeStore({ storage: localStorage });
let themeChoice = theme.choice();
function applyTheme() {
  if (themeChoice === "system") {
    delete document.documentElement.dataset["theme"];
  } else {
    document.documentElement.dataset["theme"] = themeChoice;
  }
}
applyTheme();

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
