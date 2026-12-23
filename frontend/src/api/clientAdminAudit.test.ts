import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdOnUnauthenticated, onUnauthenticated, request } from "./client";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  onUnauthenticated(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  onUnauthenticated(() => {});
});

describe("admin audit reads", () => {
  it("does not store privileged audit responses in browser HTTP cache", async () => {
    fetchMock.mockResolvedValue(new Response("[]", { status: 200 }));
    expect(await request("get", "/admin/audit")).toEqual({
      ok: true,
      data: [],
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/audit",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("returns 401 to the audit reader without signing out an unrelated session", async () => {
    const unauthenticated = vi.fn();
    onUnauthenticated(unauthenticated);
    fetchMock.mockImplementation(
      async () => new Response(null, { status: 401 }),
    );
    expect(await request("get", "/admin/audit")).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(unauthenticated).not.toHaveBeenCalled();
    await request("get", "/pantry");
    expect(unauthenticated).toHaveBeenCalledOnce();
  });

  it("does not interrupt unsaved input on a stale audit 401", async () => {
    const onHeld = vi.fn();
    const release = holdOnUnauthenticated(onHeld);
    try {
      fetchMock.mockImplementation(
        async () => new Response(null, { status: 401 }),
      );
      await request("get", "/admin/audit");
      expect(onHeld).not.toHaveBeenCalled();
      await request("get", "/pantry");
      expect(onHeld).toHaveBeenCalledOnce();
    } finally {
      release();
    }
  });
});
