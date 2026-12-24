import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOffline, onUnauthenticated, request } from "./client";

const fetchMock = vi.fn<typeof fetch>();
const signOut = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  signOut.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  isOffline.value = false;
  onUnauthenticated(signOut);
});

afterEach(() => vi.unstubAllGlobals());

describe("normal view network controls", () => {
  it.each(["get", "post"] as const)(
    "never caches or globally applies a stale %s 401",
    async (method) => {
      fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
      const result =
        method === "get"
          ? await request("get", "/auth/normal-view")
          : await request("post", "/auth/normal-view", {
              body: { enabled: true },
            });
      expect(result).toMatchObject({ ok: false, status: 401 });
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/auth/normal-view",
        expect.objectContaining({ cache: "no-store" }),
      );
      expect(signOut).not.toHaveBeenCalled();
    },
  );

  it("does not automatically resend a session-control request with a new CSRF cookie", async () => {
    const page = { cookie: "" };
    vi.stubGlobal("document", page);
    fetchMock.mockImplementation(async () => {
      page.cookie = "XSRF-TOKEN=new";
      return new Response(null, { status: 403 });
    });
    expect(
      await request("post", "/auth/normal-view", { body: { enabled: false } }),
    ).toMatchObject({ ok: false, status: 403 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
