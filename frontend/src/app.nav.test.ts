import { describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { createMemoryHistory } from "vue-router";
import App from "./App.vue";
import { i18n } from "./i18n";
import { createAppRouter } from "./router";

// Issue #103: the main navigation shows the current area, also on its sub pages.

// Public asset referenced by App.vue; not resolvable outside the dev server.
vi.mock("/favicon.svg", () => ({ default: "/favicon.svg" }));

/** The aria-current value of the main navigation link to href, or null. */
async function current(path: string, href: string): Promise<string | null> {
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  const app = createSSRApp(App).use(i18n).use(router);
  const html = await renderToString(app);
  const nav = html.match(/<nav[^>]*main-nav[\s\S]*?<\/nav>/)?.[0] ?? "";
  const link = nav.match(new RegExp(`<a [^>]*href="${href}"[^>]*>`))?.[0];
  expect(link, `main navigation link to ${href}`).toBeDefined();
  return link!.match(/aria-current="([^"]*)"/)?.[1] ?? null;
}

describe("main navigation: current area", () => {
  it.each(["/recipes", "/recipes/new", "/recipes/7", "/recipes/7/edit"])(
    "marks the recipes item on %s",
    async (path) => {
      // "page" or "true": both tell assistive technology that the item is current.
      expect(await current(path, "/recipes")).toBeOneOf(["page", "true"]);
      expect(await current(path, "/pantry")).toBeNull();
    },
  );

  it.each(["/pantry", "/account", "/privacy", "/recipes/abc"])(
    "does not mark the recipes item on %s",
    async (path) => {
      expect(await current(path, "/recipes")).toBeNull();
    },
  );
});
