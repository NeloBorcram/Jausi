import { afterEach, describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import {
  createMemoryHistory,
  createRouter,
  type RouteRecordRaw,
} from "vue-router";
import App from "./App.vue";
import { useSession } from "./account/useSession";
import { i18n } from "./i18n";
import { landingPageUrl } from "./landingPage";
import { routes } from "./router";

// The way from the app back to the landing page jausi.at.

// Public asset referenced by App.vue; not resolvable outside the dev server.
vi.mock("/favicon.svg", () => ({ default: "/favicon.svg" }));

const Stub = { render: () => null };
const stubRoutes = routes.map((route) =>
  "component" in route ? { ...route, component: Stub } : route,
) as RouteRecordRaw[];

const session = useSession();
const before = { state: session.state.value, email: session.email.value };

async function render(
  path: string,
  state: "signedIn" | "signedOut" | "unknown",
): Promise<string> {
  session.state.value = state;
  session.email.value = state === "signedIn" ? "lena@example.org" : null;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: stubRoutes,
  });
  await router.push(path);
  await router.isReady();
  return renderToString(createSSRApp(App).use(i18n).use(router));
}
const brand = (html: string) => /<a [^>]*class="brand"[^>]*>/.exec(html)![0];
const footer = (html: string) =>
  /<footer[\s\S]*?<\/footer>/.exec(html)?.[0] ?? "";

afterEach(() => {
  session.state.value = before.state;
  session.email.value = before.email;
  i18n.global.locale.value = "de";
});

describe("landing page link", () => {
  it("opens the landing page in the language of the app", () => {
    expect(landingPageUrl("de")).toBe("https://jausi.at/?lang=de&about=1");
    expect(landingPageUrl("en")).toBe("https://jausi.at/?lang=en&about=1");
  });

  it("signed out: logo and footer lead to the landing page", async () => {
    const html = await render("/login", "signedOut");
    expect(brand(html)).toContain(
      'href="https://jausi.at/?lang=de&amp;about=1"',
    );
    expect(brand(html)).toContain('aria-label="Über Jausi"');
    expect(footer(html)).toMatch(
      /href="https:\/\/jausi\.at\/\?lang=de&amp;about=1"[^>]*>Über Jausi</,
    );
  });

  it("signed out in English: both links carry the language", async () => {
    i18n.global.locale.value = "en";
    const html = await render("/login", "signedOut");
    expect(html.split("https://jausi.at/?lang=en&amp;about=1").length - 1).toBe(
      2,
    );
    expect(footer(html)).toContain(">About Jausi<");
  });

  it("signed in: the logo stays on the pantry, the menu has the link in a new tab", async () => {
    const html = await render("/recipes", "signedIn");
    expect(brand(html)).toContain('href="/pantry"');
    expect(brand(html)).toContain('aria-label="Jausi"');
    const link = /<a [^>]*jausi\.at[^>]*>/.exec(html)![0];
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener"');
    expect(link).toContain('aria-label="Über Jausi (neuer Tab)"');
  });

  it("unknown session, e.g. offline: the logo stays on the pantry", async () => {
    expect(brand(await render("/pantry", "unknown"))).toContain(
      'href="/pantry"',
    );
  });
});
