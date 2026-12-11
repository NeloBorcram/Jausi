import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Router } from "vue-router";
import { request, type ApiResult } from "../api/client";
import { takeNotice } from "../notice";
import { signOutAndLeave, takeLoginFocus } from "./signOut";
import { onLocalSignOut, resetSession, useSession } from "./useSession";

// #173: signing out from the account menu and the account page always ends on the login page.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

function answer(result: ApiResult<unknown>): void {
  requestMock.mockResolvedValueOnce(result as never);
}

function fakeRouter() {
  const push = vi.fn().mockResolvedValue(undefined);
  return { push, router: { push } as unknown as Router };
}

async function signedIn(): Promise<void> {
  answer({ ok: true, data: { email: "lena@example.org" } });
  await useSession().login("lena@example.org", "secret123");
  requestMock.mockClear();
}

beforeEach(() => {
  requestMock.mockReset();
  resetSession();
  takeLoginFocus();
  takeNotice();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sign out and leave", () => {
  it("online: ends the session at the server and goes to the login page", async () => {
    await signedIn();
    answer({ ok: true, data: undefined });
    const { push, router } = fakeRouter();

    await signOutAndLeave(router);

    expect(requestMock).toHaveBeenCalledWith("delete", "/session");
    expect(push).toHaveBeenCalledExactlyOnceWith({ name: "login" });
    expect(useSession().state.value).toBe("signedOut");
    expect(useSession().email.value).toBeNull();
    expect(takeNotice(), "no failure message").toBeNull();
  });

  it("offline: no server call, signed out on the device, no failure message", async () => {
    await signedIn();
    vi.stubGlobal("navigator", { onLine: false });
    const { push, router } = fakeRouter();

    await signOutAndLeave(router);

    expect(requestMock).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledExactlyOnceWith({ name: "login" });
    expect(useSession().email.value).toBeNull();
    expect(takeNotice()).toBeNull();
  });

  it("server error: signed out on the device anyway, the login page says so", async () => {
    await signedIn();
    answer({
      ok: false,
      kind: "error",
      status: 500,
      error: { code: "UNKNOWN", fields: [] },
    } as ApiResult<unknown>);
    const local = vi.fn();
    onLocalSignOut(local);
    const { push, router } = fakeRouter();

    await signOutAndLeave(router);

    expect(useSession().email.value).toBeNull();
    expect(local, "this tab signed itself out").toHaveBeenCalledOnce();
    expect(takeNotice()).toBe("account.logoutFailed");
    expect(push).toHaveBeenCalledExactlyOnceWith({ name: "login" });
  });

  it("server unreachable while the browser thinks it is online: no failure message", async () => {
    await signedIn();
    answer({ ok: false, kind: "offline" } as ApiResult<unknown>);
    const { push, router } = fakeRouter();

    await signOutAndLeave(router);

    expect(takeNotice()).toBeNull();
    expect(push).toHaveBeenCalledOnce();
  });

  it("the login page gets the focus request exactly once", async () => {
    await signedIn();
    answer({ ok: true, data: undefined });
    expect(takeLoginFocus(), "before signing out").toBe(false);

    await signOutAndLeave(fakeRouter().router);

    expect(takeLoginFocus()).toBe(true);
    expect(takeLoginFocus(), "taken once").toBe(false);
  });
});
