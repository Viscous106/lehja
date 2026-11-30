import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Two pages from one build: "/" and "/app/". FastAPI serves dist/ as static
// files, so /app/ resolves to dist/app/index.html with no server routing.
// In dev, the FastAPI server runs on :8000 and Vite proxies to it, so the
// app always talks to its own origin (same as in Docker).
export default defineConfig({
  plugins: [react()],
  // The camera feature loads MediaPipe on demand. Pre-bundling it keeps the dev server
  // from reloading the page the first time someone turns the camera on.
  optimizeDeps: { include: ["@mediapipe/tasks-vision"] },
  build: {
    rolldownOptions: {
      input: { main: "index.html", app: "app/index.html" },
    },
  },
  server: {
    proxy: {
      "/api": "http://localhost:8000",
      "/healthz": "http://localhost:8000",
      "/demo-audio": "http://localhost:8000",
      "/ws": { target: "ws://localhost:8000", ws: true },
    },
  },
});
