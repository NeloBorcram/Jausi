import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  holdOnUnauthenticated,
  isPageHeld,
  onUnauthenticated,
  request,
} from "./client";

// A page with unsaved input holds on 401: the sign-out handler stays quiet, the page is told.

const fetchMock = vi.fn<typeof fetch>();
const handler = vi.fn();

function unauthenticated(): Response {
  return new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED" } }), {
    status: 401,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  handler.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("document", { cookie: "" });
  onUnauthenticated(handler);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("holding on 401", () => {
  it("without a hold, a 401 runs the sign-out handler", async () => {
    fetchMock.mockResolvedValueOnce(unauthenticated());

    await request("get", "/pantry");

    expect(handler).toHaveBeenCalledOnce();
  });

  it("with a hold, the handler stays quiet and the page is told", async () => {
    fetchMock.mockResolvedValueOnce(unauthenticated());
    const onHeld = vi.fn();
    const release = holdOnUnauthenticated(onHeld);
    expect(isPageHeld()).toBe(true);

    await request("get", "/pantry");
    release();

    expect(onHeld).toHaveBeenCalledOnce();
    expect(handler).not.toHaveBeenCalled();
    expect(isPageHeld(), "released").toBe(false);
  });

  it("a hold without a callback does not count as a page with input", () => {
    const release = holdOnUnauthenticated();

    expect(isPageHeld()).toBe(false);
    release();
  });
});
