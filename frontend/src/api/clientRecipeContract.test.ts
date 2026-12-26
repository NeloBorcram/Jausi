import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import openapi from "../../../api/openapi.yaml?raw";
import recipeExample from "../../../data/test/recipe-api-example.json";
import { setLocale } from "../i18n";
import { isOffline, onUnauthenticated, request } from "./client";

// The same synthetic request, successful response and validation error are checked
// against the real application in RecipeCreateTest. IDs come from data/seed/ingredients.csv.
// This tests the real transport without starting a browser or another server.
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("document", {
    cookie: "XSRF-TOKEN=synthetic-token",
    documentElement: { lang: "de" },
  });
  setLocale("de");
  onUnauthenticated(() => {});
  isOffline.value = false;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("recipe API contract fixtures", () => {
  it("uses the documented example with the current catalogue IDs", () => {
    const spec = parse(openapi) as {
      paths: {
        "/recipes": {
          post: {
            requestBody: {
              content: { "application/json": { example: unknown } };
            };
          };
        };
      };
    };
    expect(
      spec.paths["/recipes"].post.requestBody.content["application/json"]
        .example,
    ).toEqual(recipeExample.request);
  });

  it("sends the real recipe input and reads the complete created recipe", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(recipeExample.response, { status: 201 }),
    );
    expect(
      await request("post", "/recipes", { body: recipeExample.request }),
    ).toEqual({ ok: true, data: recipeExample.response });

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "/api/recipes",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        body: JSON.stringify(recipeExample.request),
      }),
    );
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("Accept-Language")).toBe("de");
    expect(headers.get("X-XSRF-TOKEN")).toBe("synthetic-token");
  });

  it("preserves the server's validation error without retrying", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(recipeExample.validationResponse, { status: 400 }),
    );
    expect(
      await request("post", "/recipes", { body: recipeExample.invalidRequest }),
    ).toEqual({
      ok: false,
      kind: "error",
      status: 400,
      error: recipeExample.validationResponse.error,
    });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "/api/recipes",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(recipeExample.invalidRequest),
      }),
    );
  });
});
