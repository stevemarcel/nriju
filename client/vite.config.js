import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// * Acceptance uses an explicit loopback target; normal development keeps the established URL.
const apiTarget =
  process.env.NRIJU_BROWSER_ACCEPTANCE === "1"
    ? process.env.NRIJU_ACCEPTANCE_API_TARGET
    : "http://localhost:5000";

if (process.env.NRIJU_BROWSER_ACCEPTANCE === "1" && !apiTarget) {
  throw new Error("Browser acceptance requires an explicit loopback API target.");
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": apiTarget,
    },
  },
  build: {
    chunkSizeWarningLimit: 1600,
  },
});
