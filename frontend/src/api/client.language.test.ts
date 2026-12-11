import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOffline, onUnauthenticated, request } from "./client";
import { setLocale } from "../i18n";

// Issue #180 part 2: the API answers catalog names in the language from Accept-Language.

const fetchMock = vi.fn<typeof fetch>();

function sentLanguage(call = 0): string | null {
  return new Headers(fetchMock.mock.calls[call]?.[1]?.headers).get(
    "Accept-Language",
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => Response.json([]));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("document", {
    cookie: "XSRF-TOKEN=abc",
    documentElement: { lang: "de" },
  });
  onUnauthenticated(() => {});
  isOffline.value = false;
});

afterEach(() => {
  setLocale("de");
  vi.unstubAllGlobals();
});

describe("API client: language of catalog names", () => {
  it("sends the chosen UI language as Accept-Language", async () => {
    setLocale("en");
    await request("get", "/ingredients", { query: { search: "tom" } });
    expect(sentLanguage()).toBe("en");

    setLocale("de");
    await request("get", "/pantry");
    expect(sentLanguage(1)).toBe("de");
  });

  it("sends it on every request, also on changes", async () => {
    setLocale("en");
    fetchMock.mockImplementation(
      async () => new Response(null, { status: 204 }),
    );
    await request("put", "/pantry/{ingredientId}", {
      params: { ingredientId: 1 },
    });
    expect(sentLanguage()).toBe("en");
  });
});
