import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against the packaged app (Spring Boot JAR with the built frontend).
// Firefox is opt-in for browser compatibility checks; routine CI remains Chromium-only.
const browser = process.env.E2E_BROWSER ?? "chromium";
if (browser !== "chromium" && browser !== "firefox") {
  throw new Error("E2E_BROWSER must be chromium or firefox");
}
export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never" }]]
    : [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080",
    // Phone width from NFR-01.
    viewport: { width: 360, height: 740 },
    locale: "de-DE",
    // Recording every test costs about a fifth of the time; the CI repeats a failed one.
    trace: "on-first-retry",
  },
  projects: [
    {
      name: browser,
      use: {
        ...devices[
          browser === "firefox" ? "Desktop Firefox" : "Desktop Chrome"
        ],
        viewport: { width: 360, height: 740 },
      },
    },
  ],
});
