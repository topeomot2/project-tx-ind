import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// specs/modules/web.md: dev and preview on PORT (default 5173), so several
// runs can serve the app side by side. strictPort makes a taken port fail
// the start instead of moving to another port the caller does not know.
// The api's base URL comes from VITE_API_URL at build time (default
// http://localhost:3000).
const port = Number(process.env["PORT"] ?? "5173");
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error(
    `PORT must be a port number, not "${String(process.env["PORT"])}"`,
  );
}

export default defineConfig({
  plugins: [react()],
  server: { port, strictPort: true },
  preview: { port, strictPort: true },
});
