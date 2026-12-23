import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  holdOnUnauthenticated,
  isOffline,
  onUnauthenticated,
  proxyAnswered,
  request,
} from "./client";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  isOffline.value = false;
  proxyAnswered.value = false;
  onUnauthenticated(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("background permission rechecks", () => {
  it("never stores the permission response in browser HTTP cache", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ roles: ["USER"], adminConsole: false }), {
        status: 200,
      }),
    );
    const result = await request("get", "/auth/permissions");
    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/permissions",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("returns 401 to the access guard but does not sign out an unrelated page", async () => {
    const unauthenticated = vi.fn();
    onUnauthenticated(unauthenticated);
    fetchMock.mockImplementation(
      async () => new Response(null, { status: 401 }),
    );
    expect(await request("get", "/auth/permissions")).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(unauthenticated).not.toHaveBeenCalled();
    await request("get", "/pantry");
    expect(unauthenticated).toHaveBeenCalledOnce();
  });

  it("does not interrupt a form holding unsaved edits", async () => {
    const onHeld = vi.fn();
    const release = holdOnUnauthenticated(onHeld);
    try {
      fetchMock.mockImplementation(
        async () => new Response(null, { status: 401 }),
      );
      await request("get", "/auth/permissions");
      expect(onHeld).not.toHaveBeenCalled();
      await request("get", "/pantry");
      expect(onHeld).toHaveBeenCalledOnce();
    } finally {
      release();
    }
  });

  it("permission outage cannot change global connectivity indicators", async () => {
    fetchMock.mockRejectedValueOnce(new Error("unreachable"));
    expect(await request("get", "/auth/permissions")).toEqual({
      ok: false,
      kind: "offline",
    });
    expect(isOffline.value).toBe(false);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 502 }));
    await request("get", "/auth/permissions");
    expect(proxyAnswered.value).toBe(false);
    isOffline.value = true;
    proxyAnswered.value = true;
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ roles: ["USER"], adminConsole: false }), {
        status: 200,
      }),
    );
    await request("get", "/auth/permissions");
    expect(isOffline.value).toBe(true);
    expect(proxyAnswered.value).toBe(true);
  });
});
