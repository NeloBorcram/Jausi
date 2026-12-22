import { describe, expect, it, vi } from "vitest";
import { createSSRApp, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { createMemoryHistory } from "vue-router";
import App from "../../App.vue";
import { i18n } from "../../i18n";
import { legalText, renderLegal } from "../../legal";
import { createAppRouter } from "../../router";
import RegisterPage from "../account/RegisterPage.vue";
import ImprintPage from "./ImprintPage.vue";
import PrivacyPage from "./PrivacyPage.vue";

// US-31: privacy policy and imprint in the UI.

// Public asset referenced by App.vue; not resolvable outside the dev server.
vi.mock("/favicon.svg", () => ({ default: "/favicon.svg" }));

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
  it.each(["/privacy", "/imprint"])("%s is public", (path) => {
    const router = createAppRouter(createMemoryHistory());
    expect(router.resolve(path).meta.public).toBe(true);
  });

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
    if (submit >= 0) expect(link).toBeLessThan(submit);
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
    ["de", "privacy", PrivacyPage, "/privacy", "Stand 22.12.2026"],
    ["de", "imprint", ImprintPage, "/imprint", "Stand 22.12.2026"],
    ["en", "privacy", PrivacyPage, "/privacy", "As of 22.12.2026"],
    ["en", "imprint", ImprintPage, "/imprint", "As of 22.12.2026"],
  ] as const)(
    "%s %s shows the stand chip once, not in the body text",
    async (lang, kind, page, path, chip) => {
      i18n.global.locale.value = lang;
      try {
        const html = await render(page, path);
        expect(html).toContain(`class="legal-stand">${chip}<`);
        expect(html.split("22.12.2026").length - 1).toBe(1);
        const markdown = legalText(kind, lang);
        expect(markdown.split("\n")[0]).toMatch(
          /^(Stand|As of): 22\.12\.2026$/,
        );
        expect(markdown.match(/(Stand|As of):/g)).toHaveLength(1);
      } finally {
        i18n.global.locale.value = "de";
      }
    },
  );

  it("shows the rendered privacy policy with its rights", async () => {
    const html = await render(PrivacyPage, "/privacy");
    expect(html).toContain("Datenübertragbarkeit");
    expect(html).not.toMatch(/<script/i);
    expect(renderLegal("**x**")).toContain("<strong>x</strong>");
  });
});

const pageSources = import.meta.glob<string>("./*.vue", {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("legal page sources", () => {
  it("bind v-html only to the safe renderer", () => {
    expect(Object.keys(pageSources).length).toBeGreaterThan(0);
    for (const [name, source] of Object.entries(pageSources)) {
      for (const match of source.matchAll(/v-html="([^"]*)"/g)) {
        expect(source, `${name}: v-html="${match[1]}"`).toContain(
          "renderLegal",
        );
      }
    }
  });
});
