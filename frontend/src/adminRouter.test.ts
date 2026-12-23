import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import { request } from "./api/client";
import {
  clearSession,
  confirmAccount,
  resetSession,
} from "./account/useSession";
import { createAppRouter } from "./router";

vi.mock("./api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

beforeEach(() => {
  resetSession();
  requestMock.mockReset();
});

describe("admin route", () => {
  it("is protected and a signed-out visitor is redirected to login", async () => {
    clearSession();
    const router = createAppRouter(createMemoryHistory());
    expect(router.resolve("/admin").meta.public).not.toBe(true);
    await router.push("/admin");
    expect(router.currentRoute.value.name).toBe("login");
  });

  it.each([
    { adminConsole: true, roles: ["USER"] },
    { adminConsole: false, roles: ["OWNER"] },
    { roles: ["OWNER"] },
  ])(
    "redirects a signed-in visitor without the console grant: %j",
    async (data) => {
      confirmAccount("first@example.org");
      requestMock.mockResolvedValue({ ok: true, data } as never);
      const router = createAppRouter(createMemoryHistory());
      await router.push("/admin");
      expect(router.currentRoute.value.name).toBe("pantry");
    },
  );

  it("denies entry when permission retrieval is unavailable", async () => {
    confirmAccount("first@example.org");
    requestMock.mockResolvedValue({ ok: false, kind: "offline" } as never);
    const router = createAppRouter(createMemoryHistory());
    await router.push("/admin");
    expect(router.currentRoute.value.name).toBe("pantry");
  });

  it("waits for the initial session check on a direct administrative URL", async () => {
    requestMock.mockResolvedValue({
      ok: true,
      data: { adminConsole: true, roles: ["USER", "OWNER"] },
    } as never);
    let release: () => void = () => {};
    const initial = new Promise<void>((resolve) => (release = resolve));
    let started: () => void = () => {};
    const waiting = new Promise<void>((resolve) => (started = resolve));
    const router = createAppRouter(createMemoryHistory(), () => {
      started();
      return initial;
    });
    const pending = router.push("/admin");
    await waiting;
    expect(requestMock).not.toHaveBeenCalled();
    confirmAccount("first@example.org");
    release();
    await pending;
    expect(router.currentRoute.value.name).toBe("admin");
  });

  it("allows a confirmed server permission and explicitly allowed role", async () => {
    confirmAccount("first@example.org");
    requestMock.mockResolvedValue({
      ok: true,
      data: { adminConsole: true, roles: ["USER", "ADMIN"] },
    } as never);
    const router = createAppRouter(createMemoryHistory());
    await router.push("/admin");
    expect(requestMock).toHaveBeenCalledWith("get", "/auth/permissions");
    expect(router.currentRoute.value.name).toBe("admin");
  });
});
