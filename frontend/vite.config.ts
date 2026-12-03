import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

// Mode "mock" (npm run dev:mock): /api goes to the Prism mock instead of the backend.
// Prism knows the paths without /api and requires the session cookie from the contract.
const mockProxy = {
  target: "http://127.0.0.1:4010",
  rewrite: (path: string) => path.replace(/^\/api/, ""),
  headers: { cookie: "SESSION=mock" },
};

export default defineConfig(({ mode }) => ({
  plugins: [vue()],
  define: {
    // vue-i18n feature flags: Composition API only, no devtools in production.
    __VUE_I18N_FULL_INSTALL__: true,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
  },
  test: {
    exclude: ["e2e/**", "node_modules/**"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,vue}"],
      exclude: ["src/**/*.test.ts", "src/api/schema.d.ts", "src/main.ts"],
      // Floor, not target: measured 91.6 % on 03.12.2026.
      thresholds: { lines: 80 },
    },
  },
  server: {
    proxy: {
      "/api": mode === "mock" ? mockProxy : "http://localhost:8080",
      "/actuator": "http://localhost:8080",
    },
  },
}));
