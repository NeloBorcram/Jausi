import { afterEach, describe, expect, it } from "vitest";
import { createMemoryHistory } from "vue-router";
import { i18n } from "./i18n";
import { createAppRouter } from "./router";
import { resetSession, useSession } from "./account/useSession";

// Signed-out visitors are sent to the login page; the tab title follows the page.

afterEach(() => {
  resetSession();
});

describe("signed-out guard", () => {
  it("sends a signed-out visitor from the account page to the login page", async () => {
    const router = createAppRouter(createMemoryHistory());
    useSession().state.value = "signedOut";

    await router.push("/account");

    expect(router.currentRoute.value.name).toBe("login");
  });

  it("lets a signed-out visitor see the legal pages and unknown addresses", async () => {
    const router = createAppRouter(createMemoryHistory());
    useSession().state.value = "signedOut";

    await router.push("/privacy");
    expect(router.currentRoute.value.name).toBe("privacy");
    await router.push("/help");
    expect(router.currentRoute.value.name).toBe("help");
    await router.push("/shared-shopping#" + "A".repeat(43));
    expect(router.currentRoute.value.name).toBe("shared-shopping");
    expect(router.currentRoute.value.hash).toBe("#" + "A".repeat(43));
    await router.push("/gibt-es-nicht");
    expect(router.currentRoute.value.name).toBe("not-found");
  });
});

describe("document title", () => {
  it("is set after navigation, in the current language", async () => {
    const stub = { title: "" };
    (globalThis as { document?: unknown }).document = stub;
    try {
      const router = createAppRouter(createMemoryHistory());
      i18n.global.locale.value = "de";
      await router.push("/privacy");
      expect(stub.title).toContain("Datenschutz");
      expect(stub.title).toContain("Jausi");
    } finally {
      delete (globalThis as { document?: unknown }).document;
    }
  });
});
