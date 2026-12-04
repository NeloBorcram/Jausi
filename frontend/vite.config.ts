import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";

// Mode "mock" (npm run dev:mock): /api goes to the Prism mock instead of the backend.
// Prism knows the paths without /api and requires the session cookie from the contract.
const mockProxy = {
  target: "http://127.0.0.1:4010",
  rewrite: (path: string) => path.replace(/^\/api/, ""),
  headers: { cookie: "SESSION=mock" },
};

export default defineConfig(({ mode }) => ({
  plugins: [
    vue(),
    // App shell service worker for offline reading (US-30, ADR-0005): it caches only the
    // built files; data comes from the local copy in the browser, never from this cache.
    // Source: https://vite-pwa-org.netlify.app/guide/
    // Source: https://vite-pwa-org.netlify.app/guide/register-service-worker.html
    // Source: https://vite-pwa-org.netlify.app/workbox/generate-sw.html
    VitePWA({
      registerType: "autoUpdate",
      // External registerSW.js instead of an inline script (strict CSP).
      injectRegister: "script",
      // No web app manifest: Jausi is not meant to be installed.
      manifest: false,
      workbox: {
        // Take control on the first visit; not set automatically with injectRegister "script".
        clientsClaim: true,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
      },
    }),
  ],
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
      // Floor, not target; measured values are in docs/testing.md.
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
