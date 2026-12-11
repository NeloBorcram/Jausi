import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { i18n } from "../i18n";
import UpdateBanner from "./UpdateBanner.vue";
import { applyUpdate, dismiss, needRefresh } from "./updatePrompt";

// The notice "Neue Version da" with "Neu laden" and a close button.

vi.mock("./updatePrompt", async () => {
  const { ref } = await import("vue");
  return { needRefresh: ref(false), applyUpdate: vi.fn(), dismiss: vi.fn() };
});

async function html(locale: "de" | "en" = "de"): Promise<string> {
  i18n.global.locale.value = locale;
  return renderToString(
    createSSRApp({ render: () => h(UpdateBanner) }).use(i18n),
  );
}

describe("UpdateBanner", () => {
  beforeEach(() => {
    needRefresh.value = false;
    vi.mocked(applyUpdate).mockClear();
    vi.mocked(dismiss).mockClear();
  });

  it("renders nothing while no new version is waiting", async () => {
    const out = await html();
    expect(out).not.toContain("Neue Version");
    expect(out).not.toMatch(/<button/);
  });

  it("announces the new version as a status message in German", async () => {
    needRefresh.value = true;
    const out = await html("de");
    expect(out).toMatch(/role="status"/);
    expect(out).toContain("Neue Version da");
    expect(out).toMatch(
      /<button[^>]*type="button"[^>]*>\s*Neu laden\s*<\/button>/,
    );
  });

  it("has a close button with an accessible name", async () => {
    needRefresh.value = true;
    expect(await html("de")).toMatch(
      /<button[^>]*aria-label="Hinweis schließen"/,
    );
  });

  it("uses the English texts", async () => {
    needRefresh.value = true;
    const out = await html("en");
    expect(out).toContain("New version ready");
    expect(out).toMatch(/>\s*Reload\s*</);
    expect(out).toMatch(/aria-label="Close notice"/);
  });

  // At 390 px the text has about 160 px next to the two buttons; 17 characters fit in
  // one line there (16 px system font), the former "Neue Version verfügbar" took three.
  it.each(["de", "en"] as const)(
    "keeps the text short enough for one line at 390 px (%s)",
    async (locale) => {
      needRefresh.value = true;
      const out = await html(locale);
      const text = out.match(/<span[^>]*>([^<]*)<\/span>/)?.[1] ?? "";
      expect(text.length).toBeGreaterThan(0);
      expect(text.length).toBeLessThanOrEqual(17);
    },
  );

  it("remembers the previously focused element for the close button", async () => {
    needRefresh.value = true;
    // The listener sits on the notice itself; SSR shows no handlers, so the hook is a
    // data attribute the component sets when it tracks focus.
    expect(await html("de")).toMatch(/data-focus-return/);
  });
});
