import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOffline, onUnauthenticated, proxyAnswered, request } from "./client";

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

describe("feature exposure snapshot", () => {
  it("uses a fresh uncached request each time", async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ developerPreview: false }), {
          status: 200,
        }),
    );
    expect(await request("get", "/auth/features")).toEqual({
      ok: true,
      data: { developerPreview: false },
    });
    await request("get", "/auth/features");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/features",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("does not sign out a newly authenticated account or alter connectivity", async () => {
    const unauthenticated = vi.fn();
    onUnauthenticated(unauthenticated);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect(await request("get", "/auth/features")).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(unauthenticated).not.toHaveBeenCalled();
    fetchMock.mockRejectedValueOnce(new Error("unreachable"));
    expect(await request("get", "/auth/features")).toMatchObject({
      ok: false,
      kind: "offline",
    });
    expect(isOffline.value).toBe(false);
    expect(proxyAnswered.value).toBe(false);
  });
});

describe("targeted experience controls", () => {
  it("uses fresh, uncached requests for the admin flag and beta lists", async () => {
    fetchMock.mockImplementation(
      async () => new Response("[]", { status: 200 }),
    );
    await request("get", "/admin/experience-flags");
    await request("get", "/admin/experience-beta");
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/admin/experience-flags",
      expect.objectContaining({ cache: "no-store" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/admin/experience-beta",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("uses no-store and never replays a manual beta mail request after a 403", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    await request("get", "/admin/experience-beta/{targetId}/welcome", {
      params: { targetId: 7 },
    });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await request("post", "/admin/experience-beta/{targetId}/welcome", {
      params: { targetId: 7 },
      body: {
        requestId: "00000000-0000-4000-8000-000000000001",
        confirmDuplicate: false,
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/admin/experience-beta/7/welcome",
      expect.objectContaining({ cache: "no-store", method: "GET" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/admin/experience-beta/7/welcome",
      expect.objectContaining({ cache: "no-store", method: "POST" }),
    );
  });

  it("does not disrupt the session or connectivity on a stale target-control failure", async () => {
    const unauthenticated = vi.fn();
    onUnauthenticated(unauthenticated);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await request("get", "/admin/experience-beta");
    fetchMock.mockRejectedValueOnce(new Error("unreachable"));
    expect(
      await request("patch", "/admin/experience-beta", {
        body: { revision: 0, targetIds: [] },
      }),
    ).toMatchObject({ ok: false, kind: "offline" });
    expect(unauthenticated).not.toHaveBeenCalled();
    expect(isOffline.value).toBe(false);
    expect(proxyAnswered.value).toBe(false);
  });
});
