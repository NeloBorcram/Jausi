import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n } from "vue-i18n";
import { isStagingNoticeHost } from "./stagingNotice";
import StagingNotice from "./StagingNotice.vue";

afterEach(() => vi.unstubAllGlobals());

async function render(hostname: string | undefined, locale = "de") {
  vi.stubGlobal("location", hostname ? { hostname } : undefined);
  const i18n = createI18n({ legacy: false, locale });
  return renderToString(createSSRApp(StagingNotice).use(i18n));
}

describe("informational staging notice", () => {
  it("only identifies the exact staging hostname", () => {
    expect(isStagingNoticeHost("app-staging.jausi.at")).toBe(true);
    expect(isStagingNoticeHost("APP-STAGING.JAUSI.AT")).toBe(true);
    for (const host of [
      undefined,
      "",
      "app.jausi.at",
      "jausi.at",
      "localhost",
      "app-staging.jausi.at.evil.example",
      "other.app-staging.jausi.at",
      "https://app-staging.jausi.at",
      "app-staging.jausi.at:443",
    ]) {
      expect(isStagingNoticeHost(host)).toBe(false);
    }
  });

  it("renders a bilingual, non-interactive warning on staging", async () => {
    const de = await render("app-staging.jausi.at");
    const en = await render("app-staging.jausi.at", "en");
    expect(de).toContain("Testumgebung");
    expect(de).toContain("nur Testdaten");
    expect(en).toContain("Staging environment");
    expect(en).toContain("test data only");
    expect(en).toContain('role="note"');
    expect(en).not.toContain("<button");
  });

  it("renders the bundled release identity in both languages even offline", async () => {
    const version = readFileSync(
      new URL("../../../VERSION", import.meta.url),
      "utf8",
    ).trim();
    const sha = process.env.GITHUB_SHA ?? "";
    vi.stubGlobal("navigator", { onLine: false });
    const de = await render("app-staging.jausi.at");
    const en = await render("app-staging.jausi.at", "en");
    for (const html of [de, en]) {
      expect(html).toContain(`v${version}`);
      if (/^[0-9a-f]{40}$/.test(sha)) expect(html).toContain(sha.slice(0, 8));
    }
    if (!/^[0-9a-f]{40}$/.test(sha)) {
      expect(de).toContain("lokaler Build");
      expect(en).toContain("local build");
    }
  });

  it("does not render a warning in production or without browser location", async () => {
    for (const host of [undefined, "app.jausi.at", "localhost"]) {
      expect(await render(host)).not.toContain("Testumgebung");
    }
  });
});
