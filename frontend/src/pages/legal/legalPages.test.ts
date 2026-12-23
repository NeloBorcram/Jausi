import { afterEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { createMemoryHistory } from "vue-router";
import App from "../../App.vue";
import { i18n } from "../../i18n";
import { legalText, splitLegal } from "../../legal";
import { createAppRouter } from "../../router";
import RegisterPage from "../account/RegisterPage.vue";
import ImprintPage from "./ImprintPage.vue";
import PrivacyPage from "./PrivacyPage.vue";

// US-31: privacy policy and imprint in the UI.

// Public asset referenced by App.vue; not resolvable outside the dev server.
vi.mock("/favicon.svg", () => ({ default: "/favicon.svg" }));

/** While set, both pages show this text instead of the files in src/legal. */
const injectedText = vi.hoisted(() => ({ value: null as string | null }));
vi.mock("../../legal", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../legal")>();
  return {
    ...original,
    legalText: (...args: Parameters<typeof original.legalText>) =>
      injectedText.value ?? original.legalText(...args),
  };
});

async function render(component: Component, path: string): Promise<string> {
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  const app = createSSRApp(component).use(i18n).use(router);
  return renderToString(app);
}

/** Visible text of the first heading of a Markdown text. */
function firstHeading(markdown: string): string {
  const heading = markdown.match(/^#{1,3} (.+)$/m)?.[1];
  expect(heading, "legal text has a heading").toBeDefined();
  return heading!.replace(/\*\*/g, "").trim();
}

describe("legal pages without login (AK 2)", () => {
  it("links both pages in the footer for a visitor who is not logged in", async () => {
    const html = await render(App, "/login");
    const footer = html.match(/<footer[\s\S]*<\/footer>/)?.[0] ?? "";
    expect(footer).toContain('href="/privacy"');
    expect(footer).toContain('href="/imprint"');
  });
});

describe("registration form (AK 1)", () => {
  it("links the privacy policy before the account is created", async () => {
    const html = await render(RegisterPage, "/register");
    const link = html.indexOf('href="/privacy"');
    expect(link, "link to /privacy").toBeGreaterThanOrEqual(0);
    const submit = html.search(/type="submit"/);
    expect(submit, "submit button").toBeGreaterThanOrEqual(0);
    expect(link).toBeLessThan(submit);
  });
});

describe("legal page content", () => {
  it.each([
    ["privacy", PrivacyPage, "/privacy"],
    ["imprint", ImprintPage, "/imprint"],
  ] as const)(
    "the %s page shows the text for the current locale",
    async (kind, page, path) => {
      const html = await render(page, path);
      const markdown = legalText(kind, i18n.global.locale.value);
      expect(html).toContain(firstHeading(markdown));
      expect(html).not.toContain("Folgt mit");
    },
  );

  it.each([
    ["de", "privacy", PrivacyPage, "/privacy", "Stand"],
    ["de", "imprint", ImprintPage, "/imprint", "Stand"],
    ["en", "privacy", PrivacyPage, "/privacy", "As of"],
    ["en", "imprint", ImprintPage, "/imprint", "As of"],
  ] as const)(
    "%s %s shows the stand date once, not in the body text",
    async (lang, kind, page, path, label) => {
      const markdown = legalText(kind, lang);
      const date = new RegExp(`^${label}: (\\d{2}\\.\\d{2}\\.\\d{4})$`).exec(
        markdown.split("\n")[0]!,
      )?.[1];
      expect(date, "date in the first line").toBeDefined();
      expect(splitLegal(legalText(kind, "de")).stand, "same in German").toBe(
        date,
      );
      i18n.global.locale.value = lang;
      try {
        const html = await render(page, path);
        expect(html).toContain(`class="legal-stand">${label} ${date}<`);
        expect(html.split(date!).length - 1).toBe(1);
        expect(markdown.match(/(Stand|As of):/g)).toHaveLength(1);
      } finally {
        i18n.global.locale.value = "de";
      }
    },
  );

  it.each(["de", "en"] as const)(
    "%s imprint renders every heading in one document, without decorative or collapsible cards",
    async (lang) => {
      i18n.global.locale.value = lang;
      try {
        const html = await render(ImprintPage, "/imprint");
        const headings = splitLegal(legalText("imprint", lang)).sections;
        expect(html).toContain('<article class="legal-imprint-document">');
        expect(html.match(/<article\b/g)).toHaveLength(1);
        expect(
          html.match(/<section class="legal-imprint-section"/g),
        ).toHaveLength(headings.length);
        for (const { title } of headings) {
          expect(html).toContain(`<h2>${title}</h2>`);
        }
        expect(html).not.toMatch(
          /<details|<summary|legal-medallion|legal-icon/,
        );
        expect(html).toContain('href="mailto:contact@jausi.at"');
        expect(html).toContain('href="https://app.jausi.at/privacy"');
      } finally {
        i18n.global.locale.value = "de";
      }
    },
  );

  it("shows the rendered privacy policy with its rights", async () => {
    const html = await render(PrivacyPage, "/privacy");
    expect(html).toContain("Datenübertragbarkeit");
    expect(html).not.toMatch(/<script/i);
  });
});

describe("legal pages with markup in the text file", () => {
  afterEach(() => {
    injectedText.value = null;
  });

  // The pages use v-html, so every part of the text must go through the safe renderer.
  it.each([
    ["privacy", PrivacyPage, "/privacy"],
    ["imprint", ImprintPage, "/imprint"],
  ] as const)(
    "%s: lead-in, title and body are escaped",
    async (_k, page, path) => {
      injectedText.value = [
        "Stand: 01.01.2027",
        "<img src=x onerror=alert(1)> lead-in",
        "## <script>alert(2)</script> title",
        "<script>alert(3)</script> body [link](javascript:alert(4))",
      ].join("\n\n");
      const html = await render(page, path);
      for (const part of ["lead-in", "title", "body", "link"]) {
        expect(html).toContain(part);
      }
      expect(html).not.toContain("<script");
      expect(html).not.toContain("<img src=x");
      expect(html).not.toContain("javascript:");
    },
  );
});
