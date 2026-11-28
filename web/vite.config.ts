import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, the FastAPI server runs on :8000 and Vite proxies to it,
// so the app always talks to its own origin (same as in Docker).
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://localhost:8000",
      "/healthz": "http://localhost:8000",
      "/demo-audio": "http://localhost:8000",
      "/ws": { target: "ws://localhost:8000", ws: true },
    },
  },
});
