import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

// Modus "mock" (npm run dev:mock): /api geht an den Prism-Mock statt ans Backend.
// Prism kennt die Pfade ohne /api und verlangt das Sitzungscookie aus dem Vertrag.
const mockProxy = {
  target: "http://127.0.0.1:4010",
  rewrite: (pfad: string) => pfad.replace(/^\/api/, ""),
  headers: { cookie: "SITZUNG=mock" },
};

export default defineConfig(({ mode }) => ({
  plugins: [vue()],
  server: {
    proxy: {
      "/api": mode === "mock" ? mockProxy : "http://localhost:8080",
      "/actuator": "http://localhost:8080",
    },
  },
}));
