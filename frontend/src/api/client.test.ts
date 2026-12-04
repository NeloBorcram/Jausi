import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOffline, onUnauthenticated, request } from "./client";

function reply(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
  });
}

const fetchMock = vi.fn<typeof fetch>();

function sentHeaders(): Headers {
  const init = fetchMock.mock.calls[0]?.[1];
  return new Headers(init?.headers);
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("document", { cookie: "other=1; XSRF-TOKEN=abc%3D123" });
  onUnauthenticated(() => {});
  isOffline.value = false;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API client: CSRF protection", () => {
  it("sends no CSRF header on GET but same-origin cookies", async () => {
    fetchMock.mockResolvedValue(reply(200, []));
    await request("get", "/pantry");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/pantry");
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("same-origin");
    expect(sentHeaders().has("X-XSRF-TOKEN")).toBe(false);
  });

  it.each([
    ["post", "/recipes"],
    ["put", "/pantry/{ingredientId}"],
    ["delete", "/recipes/{id}"],
  ] as const)(
    "sends the CSRF header from the XSRF-TOKEN cookie on %s",
    async (method, path) => {
      fetchMock.mockResolvedValue(reply(204));
      await request(method, path, {
        params: { ingredientId: 3, id: 3 },
        body: method === "post" ? { name: "x" } : undefined,
      } as never);
      expect(sentHeaders().get("X-XSRF-TOKEN")).toBe("abc=123");
    },
  );

  it("fills in path parameters and sends the body as JSON", async () => {
    fetchMock.mockResolvedValue(reply(200, { ingredientId: 3, name: "Reis" }));
    const result = await request("put", "/pantry/{ingredientId}", {
      params: { ingredientId: 3 },
    });
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/pantry/3");
    expect(result).toEqual({
      ok: true,
      data: { ingredientId: 3, name: "Reis" },
    });

    fetchMock.mockClear();
    fetchMock.mockResolvedValue(reply(201, { id: 1 }));
    const input = {
      name: "Tomatenreis",
      ingredients: [{ ingredientId: 3 }],
      instructions: "Kochen.",
    };
    await request("post", "/recipes", { body: input });
    const init = fetchMock.mock.calls[0]![1]!;
    expect(JSON.parse(init.body as string)).toEqual(input);
    expect(sentHeaders().get("Content-Type")).toBe("application/json");
  });

  it("encodes query parameters", async () => {
    fetchMock.mockResolvedValue(reply(200, []));
    await request("get", "/ingredients", { query: { search: "eis & reis" } });
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "/api/ingredients?search=eis+%26+reis",
    );
  });
});

describe("API client: error format", () => {
  it("returns code and fields from the contract's error format", async () => {
    const error = {
      code: "VALIDATION",
      message: "Recipe could not be saved.",
      fields: [{ field: "ingredients", reason: "REQUIRED" }],
    };
    fetchMock.mockResolvedValue(reply(400, { error }));
    const result = await request("post", "/recipes", {
      body: { name: "", ingredients: [], instructions: "" },
    });
    expect(result).toEqual({ ok: false, kind: "error", status: 400, error });
  });

  it("accepts an error without message and fields", async () => {
    fetchMock.mockResolvedValue(reply(409, { error: { code: "CONFLICT" } }));
    const result = await request("post", "/account", {
      body: { email: "lena@example.org", password: "secret123" },
    });
    expect(result).toEqual({
      ok: false,
      kind: "error",
      status: 409,
      error: { code: "CONFLICT", fields: [] },
    });
  });

  it("returns code UNKNOWN when the body does not follow the format", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>Error</html>", { status: 500 }),
    );
    const result = await request("get", "/recipes");
    expect(result).toEqual({
      ok: false,
      kind: "error",
      status: 500,
      error: { code: "UNKNOWN", fields: [] },
    });
  });

  it("reports an error instead of throwing when a success response is not JSON", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>Proxy page</html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      }),
    );
    const result = await request("get", "/pantry");
    expect(result).toEqual({
      ok: false,
      kind: "error",
      status: 200,
      error: { code: "UNKNOWN", fields: [] },
    });
  });

  it("derives the code from the status for 403 and 404 without body", async () => {
    fetchMock.mockResolvedValue(reply(403));
    const forbidden = await request("delete", "/recipes/{id}", {
      params: { id: 1 },
    });
    expect(forbidden).toMatchObject({ error: { code: "FORBIDDEN" } });

    fetchMock.mockResolvedValue(reply(404));
    const missing = await request("get", "/recipes/{id}", {
      params: { id: 1 },
    });
    expect(missing).toMatchObject({ error: { code: "NOT_FOUND" } });
  });
});

describe("API client: 401", () => {
  it("calls the login hook on 401, even without body", async () => {
    const toLogin = vi.fn();
    onUnauthenticated(toLogin);
    fetchMock.mockResolvedValue(reply(401));
    const result = await request("get", "/pantry");
    expect(toLogin).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "UNAUTHENTICATED" },
    });
  });

  it("does not redirect on wrong credentials so the login page shows the error", async () => {
    const toLogin = vi.fn();
    onUnauthenticated(toLogin);
    fetchMock.mockResolvedValue(
      reply(401, { error: { code: "LOGIN_FAILED" } }),
    );
    const result = await request("post", "/session", {
      body: { email: "lena@example.org", password: "wrong123" },
    });
    expect(toLogin).not.toHaveBeenCalled();
    expect(result).toMatchObject({ error: { code: "LOGIN_FAILED" } });
  });
});

describe("API client: no connection", () => {
  it("reports offline when the server is unreachable", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const result = await request("get", "/pantry");
    expect(result).toEqual({ ok: false, kind: "offline" });
    expect(isOffline.value).toBe(true);
  });

  it("clears the offline state after the next successful response", async () => {
    isOffline.value = true;
    fetchMock.mockResolvedValue(reply(200, []));
    await request("get", "/pantry");
    expect(isOffline.value).toBe(false);
  });
});

describe("API client: CSRF cookie lost with the browser restart (#96)", () => {
  const forbidden = () =>
    reply(403, { error: { code: "FORBIDDEN", message: "Forbidden." } });
  let page: { cookie: string };
  /** The token header of each attempt, copied at the time it was sent. */
  let sent: (string | null)[];

  /** Answers in order; a 403 sets a new token cookie, as the server does. */
  function server(...replies: Response[]): void {
    fetchMock.mockImplementation(async (_url, init) => {
      sent.push(new Headers(init?.headers).get("X-XSRF-TOKEN"));
      const response = replies.shift() ?? forbidden();
      if (response.status === 403) page.cookie = "XSRF-TOKEN=new";
      return response;
    });
  }

  beforeEach(() => {
    page = { cookie: "" };
    sent = [];
    vi.stubGlobal("document", page);
  });

  it("sends a changing request once more with the new token", async () => {
    server(forbidden(), reply(204));
    const result = await request("delete", "/session");
    expect(result).toEqual({ ok: true, data: undefined });
    expect(sent).toEqual([null, "new"]);
    const [first, second] = fetchMock.mock.calls;
    expect(second![0]).toBe(first![0]);
    expect(second![1]?.method).toBe("DELETE");
  });

  it("does not retry when a token was sent", async () => {
    page.cookie = "XSRF-TOKEN=old";
    server(forbidden(), reply(204));
    const result = await request("delete", "/session");
    expect(result).toMatchObject({ ok: false, status: 403 });
    expect(sent).toEqual(["old"]);
  });

  it("does not retry a second time", async () => {
    server(forbidden(), forbidden(), reply(204));
    const result = await request("delete", "/session");
    expect(result).toMatchObject({ ok: false, status: 403 });
    expect(sent).toEqual([null, "new"]);
  });
});
