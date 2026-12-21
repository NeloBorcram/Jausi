import { beforeEach, describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createMemoryHistory, createRouter } from "vue-router";
import WriteAlert from "../components/WriteAlert.vue";
import { i18n } from "../i18n";
import { setNotice, takeNotice } from "../notice";
import LoginPage from "./account/LoginPage.vue";
import RegisterPage from "./account/RegisterPage.vue";
import NotFoundPage from "./NotFoundPage.vue";

// Structure and accessible names of pages that are otherwise only covered by E2E tests.

async function render(component: object, url = "/"): Promise<string> {
  const stub = { render: () => null };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ["pantry", "login", "register", "privacy"].map((name) => ({
      name,
      path: `/${name}`,
      component: stub,
    })),
  });
  await router.push(url);
  await router.isReady();
  const app = createSSRApp({ render: () => h(component) })
    .use(router)
    .use(i18n);
  return renderToString(app);
}

beforeEach(() => {
  takeNotice();
});

describe("not found page", () => {
  it("has a heading, a text and a way back to the pantry", async () => {
    const html = await render(NotFoundPage, "/pantry");

    expect(html).toMatch(/<h1>[^<]+<\/h1>/);
    expect(html).toContain('href="/pantry"');
  });
});

describe("write alert", () => {
  it("announces its message as an alert", async () => {
    const app = createSSRApp({
      render: () => h(WriteAlert, null, () => "Nicht gespeichert"),
    }).use(i18n);

    const html = await renderToString(app);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Nicht gespeichert");
  });
});

for (const [name, page, path, id] of [
  ["login", LoginPage, "/login", "login"],
  ["register", RegisterPage, "/register", "register"],
] as const) {
  describe(`${name} page`, () => {
    it("names the form by its heading and labels both fields", async () => {
      const html = await render(page, path);

      expect(html).toContain(`aria-labelledby="${id}-title"`);
      expect(html).toContain(`id="${id}-title"`);
      expect(html).toContain(`for="${id}-email"`);
      expect(html).toContain(`id="${id}-email"`);
      expect(html).toContain(`for="${id}-password"`);
    });

    it("has a decorative mascot and shows no error before anything was sent", async () => {
      const html = await render(page, path);

      expect(html).toMatch(/<img[^>]*class="auth-mascot"[^>]*alt=""/);
      expect(html).not.toContain('role="alert"');
      expect(html).not.toContain("aria-invalid");
    });
  });
}

describe("login page notice", () => {
  it("shows the one-off notice of the sign-out as a status", async () => {
    setNotice("account.logoutFailed");

    const html = await render(LoginPage, "/login");

    expect(html).toContain('role="status" class="auth-notice"');
    expect(html).toContain(
      "<span>Abmelden hat nicht geklappt. Du wurdest auf diesem Gerät trotzdem abgemeldet.</span>",
    );
    expect(takeNotice(), "shown once").toBeNull();
  });

  it("shows the expired-session hint only when asked for", async () => {
    const plain = await render(LoginPage, "/login");
    const expired = await render(LoginPage, "/login?expired=1");

    expect(plain).not.toContain('role="status"');
    expect(expired).toContain('role="status" class="auth-notice"');
  });
});
