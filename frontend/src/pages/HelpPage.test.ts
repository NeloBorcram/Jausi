import { afterEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createMemoryHistory, createRouter } from "vue-router";
import { i18n } from "../i18n";
import { resetSession, useSession } from "../account/useSession";
import HelpPage from "./HelpPage.vue";

const fixture = vi.hoisted(() => ({ permissions: null as unknown }));
vi.mock("../account/useAdminAccess", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../account/useAdminAccess")>()),
  useAdminAccess: () => ({ permissions: { value: fixture.permissions } }),
}));

afterEach(() => {
  resetSession();
  fixture.permissions = null;
  i18n.global.locale.value = "de";
});

async function render(): Promise<string> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ["help", "login", "admin"].map((name) => ({
      name,
      path: `/${name}`,
      component: { render: () => null },
    })),
  });
  await router.push("/help");
  return renderToString(
    createSSRApp({ render: () => h(HelpPage) })
      .use(router)
      .use(i18n),
  );
}

describe("in-app help", () => {
  it("renders a German visitor guide and a sign-in link without management content", async () => {
    useSession().state.value = "signedOut";
    fixture.permissions = { adminConsole: true, roles: ["USER", "OWNER"] };
    const html = await render();
    expect(html).toContain("Hilfe &amp; Anleitung");
    expect(html).toContain("Vorrat pflegen");
    expect(html).toContain('href="/login"');
    expect(html).not.toContain("Owner und Betrieb");
  });

  it("renders English user guidance in the chosen language", async () => {
    useSession().state.value = "signedIn";
    i18n.global.locale.value = "en";
    const html = await render();
    expect(html).toContain("Help &amp; guide");
    expect(html).toContain("Shared household");
    expect(html).not.toContain('href="/login"');
    expect(html).not.toContain("Administration and feature access");
  });

  it("renders only the moderator help for a confirmed moderator", async () => {
    useSession().state.value = "signedIn";
    fixture.permissions = { adminConsole: true, roles: ["USER", "MODERATOR"] };
    const html = await render();
    expect(html).toContain("Moderation");
    expect(html).not.toContain("Administration und Funktionsfreigaben");
    expect(html).not.toContain("Owner und Betrieb");
  });

  it("renders administrative and operating guidance for a confirmed owner", async () => {
    useSession().state.value = "signedIn";
    fixture.permissions = { adminConsole: true, roles: ["USER", "OWNER"] };
    const html = await render();
    expect(html).toContain("Administration und Funktionsfreigaben");
    expect(html).toContain("Owner und Betrieb");
    expect(html).toContain('href="/admin"');
  });
});
