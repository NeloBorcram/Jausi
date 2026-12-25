import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onUnauthenticated, request } from "./client";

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

describe("app-local session revocation transport", () => {
  it("sends an uncached CSRF-protected POST without identifiers", async () => {
    vi.stubGlobal("document", { cookie: "XSRF-TOKEN=synthetic-token" });
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ revokedCount: 2 })),
    );
    expect(
      await request(
        "post",
        "/account/sessions/revoke-others" as never,
        { body: {} } as never,
      ),
    ).toEqual({ ok: true, data: { revokedCount: 2 } });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/account/sessions/revoke-others",
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        body: "{}",
      }),
    );
    expect(
      new Headers(fetchMock.mock.calls[0]![1]?.headers).get("X-XSRF-TOKEN"),
    ).toBe("synthetic-token");
  });

  it("never automatically repeats revocation after a 403 issues a new CSRF cookie", async () => {
    const page = { cookie: "" };
    vi.stubGlobal("document", page);
    fetchMock.mockImplementation(async () => {
      page.cookie = "XSRF-TOKEN=new-token";
      return new Response(null, { status: 403 });
    });
    await expect(
      request(
        "post",
        "/account/sessions/revoke-others" as never,
        { body: {} } as never,
      ),
    ).resolves.toMatchObject({ ok: false, status: 403 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not globally sign out a newly established account on a stale revocation response", async () => {
    const signOut = vi.fn();
    onUnauthenticated(signOut);
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    expect(
      await request(
        "post",
        "/account/sessions/revoke-others" as never,
        { body: {} } as never,
      ),
    ).toMatchObject({ ok: false, status: 401 });
    expect(signOut).not.toHaveBeenCalled();
  });
});
