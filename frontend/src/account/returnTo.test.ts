import { describe, expect, it } from "vitest";
import { createMemoryHistory } from "vue-router";
import { createAppRouter } from "../router";
import { afterLoginTarget, loginRedirect, safeReturnTo } from "./returnTo";

// Finding 7: expired session -> login with hint -> back to the page the user was on.

const router = createAppRouter(createMemoryHistory());

describe("safeReturnTo", () => {
  it.each(["/recipes/7", "/pantry", "/recipes/7/edit?x=1"])(
    "accepts the in-app path %s",
    (path) => {
      expect(safeReturnTo(path)).toBe(path);
    },
  );

  it.each([
    "//evil.example/x",
    "https://evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "recipes/7",
    "",
    "/login",
    "/login?returnTo=%2Fpantry",
    "/register",
    undefined,
    null,
    42,
    ["/pantry", "/recipes"],
  ])("rejects %s", (value) => {
    expect(safeReturnTo(value)).toBeNull();
  });
});

describe("loginRedirect", () => {
  it("goes to the login page with the current path and the expired flag", () => {
    const resolved = router.resolve(loginRedirect("/recipes/7"));
    expect(resolved.name).toBe("login");
    expect(resolved.query.returnTo).toBe("/recipes/7");
    expect(resolved.query.expired).toBe("1");
  });

  it("keeps the query string of the page", () => {
    const resolved = router.resolve(loginRedirect("/recipes?filter=ready"));
    expect(resolved.query.returnTo).toBe("/recipes?filter=ready");
  });
});

describe("afterLoginTarget", () => {
  it("returns to the remembered page", () => {
    const resolved = router.resolve(
      afterLoginTarget({ returnTo: "/recipes/7" }),
    );
    expect(resolved.fullPath).toBe("/recipes/7");
  });

  it("falls back to the pantry without returnTo", () => {
    expect(router.resolve(afterLoginTarget({})).name).toBe("pantry");
  });

  it("falls back to the pantry for an unsafe returnTo", () => {
    expect(
      router.resolve(afterLoginTarget({ returnTo: "https://evil.example" }))
        .name,
    ).toBe("pantry");
  });
});
