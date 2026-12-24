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
