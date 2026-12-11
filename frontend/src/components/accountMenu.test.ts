import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createMemoryHistory, createRouter } from "vue-router";
import { i18n } from "../i18n";
import AccountAvatar from "./AccountAvatar.vue";
import AccountMenu from "./AccountMenu.vue";

// #173: the account menu at the avatar, closed state as the server-side render shows it.

async function render(
  component: object,
  props: Record<string, unknown>,
): Promise<string> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ["account", "privacy", "imprint"].map((name) => ({
      name,
      path: `/${name}`,
      component: { render: () => null },
    })),
  });
  await router.push("/account");
  await router.isReady();
  const app = createSSRApp({ render: () => h(component, props) })
    .use(router)
    .use(i18n);
  return renderToString(app);
}

describe("avatar", () => {
  it("shows the initial, decorative for screen readers", async () => {
    const html = await render(AccountAvatar, { initial: "L" });

    expect(html).toContain(">L<");
    expect(html).toContain('aria-hidden="true"');
  });
});

describe("account menu, closed", () => {
  const props = { initial: "L", email: "lena@example.org" };

  it("has one button named Konto-Menü that controls the panel and starts collapsed", async () => {
    const html = await render(AccountMenu, props);

    expect(html).toMatch(/<button[^>]*aria-label="Konto-Menü"/);
    expect(html).toContain('aria-expanded="false"');
    const controls = /aria-controls="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`id="${controls}"`);
  });

  it("holds the entries in order: head with e-mail, Konto, Datenschutz, Impressum, Abmelden", async () => {
    const html = await render(AccountMenu, props);

    const order = [
      "lena@example.org",
      ">Konto<",
      ">Datenschutz<",
      ">Impressum<",
      ">Abmelden<",
    ].map((text) => html.indexOf(text));
    expect(
      order.every((i) => i >= 0),
      "all entries exist",
    ).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain('href="/account"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/imprint"');
  });

  it("is a labelled region, not role=menu, and hidden while closed", async () => {
    const html = await render(AccountMenu, props);

    expect(html).toMatch(/role="region"[^>]*aria-label="Konto-Menü"/);
    expect(html).not.toContain('role="menu"');
    expect(html).toMatch(/class="account-menu-panel"[^>]*display:\s*none/);
  });

  it("marks the sheet grip as decorative", async () => {
    const html = await render(AccountMenu, props);

    expect(html).toMatch(/class="account-menu-grip"[^>]*aria-hidden="true"/);
  });
});
