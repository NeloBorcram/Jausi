import { afterEach, describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import {
  createMemoryHistory,
  createRouter,
  type RouteRecordRaw,
} from "vue-router";
import App from "./App.vue";
import { i18n } from "./i18n";
import { needRefresh } from "./pwa/updatePrompt";
import { routes } from "./router";
import css from "./style.css?raw";
import bannerSfc from "./pwa/UpdateBanner.vue?raw";

// The update notice is fixed at the bottom. While it shows, the content keeps room below,
// so the notice covers no list entry; after "Close" focus can land on <main>.
// Layout and focus are not testable in E2E: needRefresh only changes on a real service
// worker update, which Playwright cannot fake (the worker script is not routed, and the
// production bundle does not export the module). So structure and CSS are checked here.

vi.mock("/favicon.svg", () => ({ default: "/favicon.svg" }));

const Stub = { render: () => null };
const stubRoutes = routes.map((route) =>
  "component" in route ? { ...route, component: Stub } : route,
) as RouteRecordRaw[];

async function mainTag(): Promise<string> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: stubRoutes,
  });
  await router.push("/privacy");
  await router.isReady();
  const html = await renderToString(createSSRApp(App).use(i18n).use(router));
  return html.match(/<main[^>]*>/)?.[0] ?? "";
}

describe("App with the update notice", () => {
  afterEach(() => {
    needRefresh.value = false;
  });

  it("main can take focus by script, not by Tab", async () => {
    expect(await mainTag()).toMatch(/tabindex="-1"/);
  });

  it("main keeps room at the bottom only while the notice shows", async () => {
    expect(await mainTag()).not.toMatch(/content--update-banner/);
    needRefresh.value = true;
    expect(await mainTag()).toMatch(/content--update-banner/);
  });

  it("the room equals the notice height", () => {
    const rule = css.match(/\.content--update-banner\s*\{[^}]*\}/g) ?? [];
    expect(rule.join("\n")).toMatch(
      /padding-bottom:[^;]*--update-banner-height/,
    );
    expect(css).toMatch(/--update-banner-height:/);
  });

  it("shows the whole text: no clipping, two rows on narrow screens", () => {
    const style = bannerSfc.match(/<style[^>]*>([\s\S]*)<\/style>/)?.[1] ?? "";
    expect(style).not.toMatch(/text-overflow:\s*ellipsis/);
    expect(style).not.toMatch(/white-space:\s*nowrap/);
    const narrow = style.match(
      /@media\s*\(max-width:\s*(\d+(?:\.\d+)?)px\)\s*\{([\s\S]*?)\n\}/g,
    );
    const below420 = (narrow ?? []).filter((block) => {
      const width = Number(block.match(/max-width:\s*([\d.]+)px/)?.[1]);
      return width < 420 && /\.update-banner\b/.test(block);
    });
    expect(below420.join("\n")).toMatch(/flex-wrap:\s*wrap/);
    expect(css).toMatch(
      /@media\s*\(max-width:\s*4[01]\d(?:\.\d+)?px\)\s*\{[^@]*--update-banner-height:/,
    );
  });

  it("sits above whatever is pinned at the bottom (navigation bar, footer)", () => {
    const bottom = /bottom:[^;]*;/.exec(bannerSfc)?.[0] ?? "";
    expect(bottom).toContain("--bottom-inset");
  });
});
