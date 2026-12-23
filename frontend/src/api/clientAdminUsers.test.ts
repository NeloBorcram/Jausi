import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdOnUnauthenticated, onUnauthenticated, request } from "./client";

const fetchMock = vi.fn<typeof fetch>();
const options = { query: { q: "first@example.org", limit: 25 } };

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  onUnauthenticated(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  onUnauthenticated(() => {});
});

describe("admin user directory reads", () => {
  it("encodes bounded query and never caches privileged account data", async () => {
    const body = { users: [], truncated: false };
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(body), { status: 200 }),
    );
    expect(await request("get", "/admin/users", options)).toEqual({
      ok: true,
      data: body,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/users?q=first%40example.org&limit=25",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
  });

  it("does not sign out a new session when an old directory read returns 401", async () => {
    const unauthenticated = vi.fn();
    onUnauthenticated(unauthenticated);
    fetchMock.mockImplementation(
      async () => new Response(null, { status: 401 }),
    );
    expect(await request("get", "/admin/users", options)).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(unauthenticated).not.toHaveBeenCalled();
    await request("get", "/pantry");
    expect(unauthenticated).toHaveBeenCalledOnce();
  });

  it("does not interrupt unsaved input on a stale directory 401", async () => {
    const onHeld = vi.fn();
    const release = holdOnUnauthenticated(onHeld);
    try {
      fetchMock.mockImplementation(
        async () => new Response(null, { status: 401 }),
      );
      await request("get", "/admin/users", options);
      expect(onHeld).not.toHaveBeenCalled();
      await request("get", "/pantry");
      expect(onHeld).toHaveBeenCalledOnce();
    } finally {
      release();
    }
  });
});
