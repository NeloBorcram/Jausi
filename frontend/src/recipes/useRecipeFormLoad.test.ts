import { beforeEach, describe, expect, it, vi } from "vitest";
import { isOffline, request } from "../api/client";
import { apiError } from "./testData";
import { useRecipeForm } from "./useRecipeForm";

// US-06: loading the recipe for editing can fail; the form then keeps its failure.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

beforeEach(() => {
  requestMock.mockReset();
  isOffline.value = false;
});

describe("loading a recipe for editing fails", () => {
  it("offline: the app is offline and the form keeps the failure, nothing is filled in", async () => {
    requestMock.mockResolvedValueOnce({ ok: false, kind: "offline" } as never);
    const form = useRecipeForm(7);

    await form.load();

    expect(isOffline.value).toBe(true);
    expect(form.failure.value).toEqual({ kind: "offline" });
    expect(form.name.value).toBe("");
    expect(form.lines.value).toEqual([]);
  });

  it("recipe not found: the failure is kept, the app is not offline", async () => {
    requestMock.mockResolvedValueOnce(apiError(404, "NOT_FOUND") as never);
    const form = useRecipeForm(7);

    await form.load();

    expect(isOffline.value).toBe(false);
    expect(form.failure.value).toMatchObject({
      kind: "error",
      error: { code: "NOT_FOUND" },
    });
  });

  it("a proxy error counts as no connection, so the recheck reloads the page", async () => {
    requestMock.mockResolvedValueOnce(apiError(502, "BAD_GATEWAY") as never);
    const form = useRecipeForm(7);

    await form.load();

    expect(isOffline.value).toBe(true);
  });

  it("without an id there is nothing to load", async () => {
    const form = useRecipeForm();

    await form.load();

    expect(requestMock).not.toHaveBeenCalled();
  });
});
