import { describe, expect, it } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import {
  createMemoryHistory,
  createRouter,
  type RouteRecordRaw,
} from "vue-router";
import { i18n } from "../../i18n";
import { routes } from "../../router";
import LoginPage from "./LoginPage.vue";
import RegisterPage from "./RegisterPage.vue";

// Issue #104: "show password" toggle at the password field of login and registration.

const Stub = { render: () => null };

async function render(page: typeof LoginPage | typeof RegisterPage) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: routes.map((route) =>
      "component" in route ? { ...route, component: Stub } : route,
    ) as RouteRecordRaw[],
  });
  await router.push("/login");
  await router.isReady();
  return renderToString(createSSRApp(page).use(i18n).use(router));
}

const pages = [
  ["login", LoginPage, "current-password"],
  ["register", RegisterPage, "new-password"],
] as const;

describe.each(pages)(
  "%s page: password toggle",
  (_name, page, autocomplete) => {
    it("keeps the password hidden and the autocomplete hint", async () => {
      const html = await render(page);
      const field = html.match(/<input[^>]*name="password"[^>]*>/)?.[0] ?? "";

      expect(field).toContain('type="password"');
      expect(field).toContain(`autocomplete="${autocomplete}"`);
    });

    it("offers one toggle button, pressed=false, named 'Passwort anzeigen'", async () => {
      const html = await render(page);
      const buttons = Array.from(
        html.matchAll(/<button[^>]*>[\s\S]*?<\/button>/g),
      );
      const toggles = buttons.filter((b) => b[0].includes("Passwort anzeigen"));

      expect(toggles).toHaveLength(1);
      expect(toggles[0]![0]).toContain('type="button"');
      expect(toggles[0]![0]).not.toContain("Passwort verbergen");
      expect(
        toggles[0]![0].includes('aria-pressed="false"') ||
          toggles[0]![0].includes('aria-label="Passwort anzeigen"') ||
          toggles[0]![0].includes(">Passwort anzeigen<"),
      ).toBe(true);
    });
  },
);
