import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  holdOnUnauthenticated,
  isOffline,
  onUnauthenticated,
  proxyAnswered,
  request,
} from "./client";

const fetchMock = vi.fn<typeof fetch>();
const controls = [
  {
    method: "get",
    path: "/admin/operations",
    options: {},
    url: "/api/admin/operations",
  },
  {
    method: "post",
    path: "/admin/operations/deletions/{operationId}/retry",
    options: {
      params: { operationId: "00000000-0000-4000-8000-000000000001" },
      body: { confirmed: true },
    },
    url: "/api/admin/operations/deletions/00000000-0000-4000-8000-000000000001/retry",
  },
  {
    method: "post",
    path: "/admin/users/{targetId}/roles",
    options: {
      params: { targetId: 43 },
      body: { role: "ADMIN", granted: true },
    },
    url: "/api/admin/users/43/roles",
  },
  {
    method: "post",
    path: "/account/deletion",
    options: { body: { confirmed: true } },
    url: "/api/account/deletion",
  },
  {
    method: "post",
    path: "/account/deletion/reauthenticate",
    options: { body: {} },
    url: "/api/account/deletion/reauthenticate",
  },
  {
    method: "get",
    path: "/account/deletion",
    options: {},
    url: "/api/account/deletion",
  },
  {
    method: "post",
    path: "/account/sessions/revoke-others",
    options: { body: {} },
    url: "/api/account/sessions/revoke-others",
  },
  {
    method: "patch",
    path: "/account/feature-preferences",
    options: { body: { feature: "developer-preview", enabled: false } },
    url: "/api/account/feature-preferences",
  },
  {
    method: "get",
    path: "/account/feature-preferences",
    options: {},
    url: "/api/account/feature-preferences",
  },
  {
    method: "post",
    path: "/admin/users/{accountId}/status",
    options: { params: { accountId: 42 }, body: { enabled: false } },
    url: "/api/admin/users/42/status",
  },
  {
    method: "post",
    path: "/admin/users/{targetId}/status",
    options: { params: { targetId: 43 }, body: { enabled: false } },
    url: "/api/admin/users/43/status",
  },
] as const;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("document", { cookie: "XSRF-TOKEN=synthetic%3Dtoken" });
  onUnauthenticated(() => {});
  isOffline.value = false;
  proxyAnswered.value = false;
});
afterEach(() => {
  vi.unstubAllGlobals();
  onUnauthenticated(() => {});
});

// The contract definitions are supplied by the dependent feature PRs. Runtime path
// assertions remain strict even while this prerequisite branch has the older schema.
function send(control: (typeof controls)[number]) {
  return request(
    control.method,
    control.path as never,
    control.options as never,
  );
}

describe.each(controls)("security control $method $path", (control) => {
  it("uses the exact resolved URL, same-origin cookies and no-store without removing CSRF", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ complete: true })),
    );
    expect(await send(control)).toEqual({ ok: true, data: { complete: true } });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(control.url);
    expect(init).toMatchObject({
      method: control.method.toUpperCase(),
      credentials: "same-origin",
      cache: "no-store",
    });
    const headers = new Headers(init?.headers);
    if (control.method === "get") {
      expect(headers.has("X-XSRF-TOKEN")).toBe(false);
      expect(init?.body).toBeUndefined();
    } else {
      expect(headers.get("X-XSRF-TOKEN")).toBe("synthetic=token");
      expect(headers.get("Content-Type")).toBe("application/json");
      expect(JSON.parse(String(init?.body))).toEqual(control.options.body);
    }
  });

  it("does not replay a forbidden response when it installs a new CSRF cookie", async () => {
    const document = { cookie: "" };
    vi.stubGlobal("document", document);
    fetchMock.mockImplementation(async () => {
      document.cookie = "XSRF-TOKEN=rotated-token";
      return new Response(JSON.stringify({ error: { code: "FORBIDDEN" } }), {
        status: 403,
      });
    });
    expect(await send(control)).toMatchObject({
      ok: false,
      status: 403,
      error: { code: "FORBIDDEN" },
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("returns 401 to its owner without global sign-out or held-form callbacks", async () => {
    const signOut = vi.fn(),
      discardForm = vi.fn();
    onUnauthenticated(signOut);
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    expect(await send(control)).toMatchObject({ ok: false, status: 401 });
    expect(signOut).not.toHaveBeenCalled();
    const release = holdOnUnauthenticated(discardForm);
    try {
      expect(await send(control)).toMatchObject({ ok: false, status: 401 });
      expect(discardForm).not.toHaveBeenCalled();
    } finally {
      release();
    }
  });

  it.each([401, 403, 502, 503, 504])(
    "does not overwrite global connectivity/proxy state on %i",
    async (status) => {
      isOffline.value = true;
      proxyAnswered.value = false;
      fetchMock.mockResolvedValue(new Response(null, { status }));
      await send(control);
      expect(isOffline.value).toBe(true);
      expect(proxyAnswered.value).toBe(false);
      expect(fetchMock).toHaveBeenCalledOnce();
    },
  );

  it("does not mark the entire app offline when a control request rejects", async () => {
    proxyAnswered.value = true;
    fetchMock.mockRejectedValue(new Error("synthetic timeout"));
    expect(await send(control)).toEqual({ ok: false, kind: "offline" });
    expect(isOffline.value).toBe(false);
    expect(proxyAnswered.value).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});

it("classifies the admin template before resolving its account path parameter", async () => {
  const page = { cookie: "" };
  vi.stubGlobal("document", page);
  fetchMock.mockImplementation(async () => {
    page.cookie = "XSRF-TOKEN=rotated";
    return new Response(null, { status: 403 });
  });
  await request(
    "post",
    "/admin/users/{accountId}/status" as never,
    { params: { accountId: 98765 }, body: { enabled: true } } as never,
  );
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/admin/users/98765/status");
  expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe("no-store");
});
