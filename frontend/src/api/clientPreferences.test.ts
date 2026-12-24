import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onUnauthenticated, request } from "./client";

const fetchMock = vi.fn<typeof fetch>();
const saved = {
  enabled: true,
  diet: "VEGAN",
  preferredCookingMinutes: 30,
  preferredServings: 2,
} as const;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  onUnauthenticated(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  onUnauthenticated(() => {});
});

describe("optional personal preferences", () => {
  it("does not cache reads or writes", async () => {
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify(saved)),
    );
    expect(await request("get", "/account/preferences")).toEqual({
      ok: true,
      data: saved,
    });
    const body = {
      diet: "VEGAN",
      preferredCookingMinutes: 30,
      preferredServings: 2,
    } as const;
    expect(await request("put", "/account/preferences", { body })).toEqual({
      ok: true,
      data: saved,
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/account/preferences",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/account/preferences",
      expect.objectContaining({
        method: "PUT",
        cache: "no-store",
        body: JSON.stringify(body),
      }),
    );
  });

  it("does not retry a refused save with a newly-issued CSRF cookie", async () => {
    const fakeDocument = { cookie: "" };
    vi.stubGlobal("document", fakeDocument);
    fetchMock.mockImplementation(async () => {
      fakeDocument.cookie = "XSRF-TOKEN=new-token";
      return new Response(null, { status: 403 });
    });
    await expect(
      request("put", "/account/preferences", {
        body: {
          diet: null,
          preferredCookingMinutes: null,
          preferredServings: null,
        },
      }),
    ).resolves.toMatchObject({ ok: false, status: 403 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not sign out a newly-established session on a stale read", async () => {
    const handler = vi.fn();
    onUnauthenticated(handler);
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    expect(await request("get", "/account/preferences")).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(handler).not.toHaveBeenCalled();
  });
});
