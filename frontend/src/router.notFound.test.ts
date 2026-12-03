import { describe, expect, it } from "vitest";
import { createMemoryHistory } from "vue-router";
import { createAppRouter } from "./router";

// Finding 20: unknown URLs get their own view instead of a silent redirect.

describe("router: not found", () => {
  const router = createAppRouter(createMemoryHistory());

  it.each(["/does/not/exist", "/recipes/abc", "/recipes/7/delete"])(
    "shows the not-found view for %s and keeps the URL",
    async (path) => {
      await router.push(path);
      expect(router.currentRoute.value.name).toBe("not-found");
      expect(router.currentRoute.value.fullPath).toBe(path);
      expect(router.currentRoute.value.meta.titleKey).toMatch(/^pages\./);
    },
  );

  it("still opens the pantry for the start path", async () => {
    await router.push("/");
    expect(router.currentRoute.value.name).toBe("pantry");
  });
});
