import { describe, expect, it } from "vitest";
import { createMemoryHistory } from "vue-router";
import { createAppRouter } from "./router";

describe("router", () => {
  const router = createAppRouter(createMemoryHistory());

  it.each([
    ["login", "/login"],
    ["register", "/register"],
    ["pantry", "/pantry"],
    ["household", "/household"],
    ["join-household", "/join-household"],
    ["shopping", "/shopping"],
    ["cooking", "/cooking"],
    ["shared-shopping", "/shared-shopping"],
    ["archive", "/recipes"],
    ["recipe-oauth-consent", "/recipes/oauth-consent"],
    ["recipe-create", "/recipes/new"],
    ["starter-recipe", "/recipes/starter/apple-oats"],
    ["recipe", "/recipes/7"],
    ["recipe-edit", "/recipes/7/edit"],
    ["account", "/account"],
    ["admin", "/admin"],
    ["privacy", "/privacy"],
    ["imprint", "/imprint"],
  ])("contains the MVP route %s at %s", (name, path) => {
    expect(router.resolve(path).name).toBe(name);
  });

  it("opens the pantry without a path", async () => {
    await router.push("/");
    expect(router.currentRoute.value.name).toBe("pantry");
  });

  it("makes only login, register, legal and shopping invitation or guest pages public", () => {
    const publicRoutes = router
      .getRoutes()
      .filter((route) => route.meta.public)
      .map((route) => route.name)
      .sort();
    expect(publicRoutes).toEqual([
      "imprint",
      "join-household",
      "join-shopping",
      "login",
      "privacy",
      "register",
      "shared-shopping",
    ]);
  });

  it("gives every page a title key", () => {
    const pages = router.getRoutes().filter((route) => !route.redirect);
    expect(pages).toHaveLength(22);
    expect(pages.map((route) => route.name)).toContain("recipe-integration");
    expect(pages.map((route) => route.name)).toContain("recipe-oauth-consent");
    expect(pages.map((route) => route.name)).toContain("not-found");
    for (const route of pages) {
      expect(route.meta.titleKey, String(route.name)).toMatch(/^pages\./);
    }
  });
});
