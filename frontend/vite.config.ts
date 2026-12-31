import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";
import { manifest } from "./src/pwa/manifest";
import { adminMockPlugin } from "./scripts/dev-admin-mock.mjs";
import { releaseMetadata } from "./scripts/release-version.mjs";

const version = readFileSync(
  new URL("../VERSION", import.meta.url),
  "utf8",
).trim();
const release = releaseMetadata(
  version,
  process.env.GITHUB_SHA,
  process.env.JAUSI_BUILD_REVISION,
);

// Mode "mock" (npm run dev:mock): /api goes to the loopback contract preview.
// It generates synthetic responses, not authenticated sessions.
const mockProxy = {
  target: "http://127.0.0.1:4010",
  rewrite: (path: string) => path.replace(/^\/api/, ""),
};

const apiPort = process.env.JAUSI_LOCAL_API_PORT ?? "8080";
if (!/^\d+$/.test(apiPort) || Number(apiPort) < 1 || Number(apiPort) > 65535)
  throw new Error("Invalid local API port");
const localApi = `http://127.0.0.1:${apiPort}`;
const isMock = (mode: string, command: string) =>
  command === "serve" && (mode === "mock" || mode === "mock-admin");

export default defineConfig(({ mode, command }) => ({
  plugins: [
    vue(),
    {
      name: "jausi-public-release-metadata",
      apply: "build",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "status-version.json",
          source: JSON.stringify({ version: release.version }) + "\n",
        });
      },
    },
    ...(command === "serve" && mode === "mock-admin"
      ? [adminMockPlugin()]
      : []),
    // App shell service worker for offline reading (US-30, ADR-0005): it caches only the
    // built files; data comes from the local copy in the browser, never from this cache.
    // Source: https://vite-pwa-org.netlify.app/guide/
    // Source: https://vite-pwa-org.netlify.app/guide/register-service-worker.html
    // Source: https://vite-pwa-org.netlify.app/workbox/generate-sw.html
    VitePWA({
      // A new version waits until the user clicks "Reload" (src/pwa/updatePrompt.ts).
      // Source: https://vite-pwa-org.netlify.app/guide/prompt-for-update.html
      registerType: "prompt",
      // Registered from main.ts via virtual:pwa-register, bundled (strict CSP).
      injectRegister: false,
      // Manifest with app icons (src/pwa/manifest.ts).
      manifest,
      workbox: {
        // Take control on the first visit (offline copy). skipWaiting stays off: the new
        // worker waits for the SKIP_WAITING message sent by the click on "Reload".
        clientsClaim: true,
        skipWaiting: false,
        // A deployment must not leave online navigation on the old shell. Only
        // known client routes may fall back to the precached HTML on network failure.
        // Source: https://developer.chrome.com/docs/workbox/migration/migrate-from-v5
        navigateFallback: null,
        directoryIndex: null,
        runtimeCaching: [
          {
            urlPattern: ({ request, url, sameOrigin }) =>
              sameOrigin &&
              request.mode === "navigate" &&
              /^\/(?:|login|register|account(?:\/avatar)?|admin|pantry|household|join-household|shopping|cooking|join-shopping|shared-shopping|recipes(?:\/(?:new|integration|starter\/[^/]+|[0-9]+(?:\/edit)?))?|help|privacy|imprint)\/?$/.test(
                url.pathname,
              ),
            handler: "NetworkOnly",
            options: {
              precacheFallback: { fallbackURL: "/index.html" },
              plugins: [
                {
                  fetchDidSucceed: async ({ response }) => {
                    if ([502, 503, 504].includes(response.status))
                      throw new Error("App origin unavailable");
                    return response;
                  },
                },
              ],
            },
          },
        ],
        globPatterns: ["**/*.{js,css,html,svg,png,webp,woff2}"],
      },
    }),
  ],
  define: {
    __JAUSI_VERSION__: JSON.stringify(release.version),
    __JAUSI_REVISION__: JSON.stringify(release.revision),
    // vue-i18n feature flags: Composition API only, no devtools in production.
    __VUE_I18N_FULL_INSTALL__: true,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
  },
  test: {
    exclude: ["e2e/**", "node_modules/**"],
    // Global CSS as text for layout rule tests (style.css?raw); otherwise empty.
    css: { include: [/src\/style\.css/] },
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
      "/api": isMock(mode, command) ? mockProxy : localApi,
      "/swagger": localApi,
      "/actuator": isMock(mode, command) ? mockProxy.target : localApi,
      "/oauth2": isMock(mode, command) ? mockProxy.target : localApi,
      "/login/oauth2": isMock(mode, command) ? mockProxy.target : localApi,
    },
  },
}));
