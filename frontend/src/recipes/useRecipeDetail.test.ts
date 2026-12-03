import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import { errorText, i18n } from "../i18n";
import { TOMATENREIS, apiError, ok } from "./testData";
import { useRecipeDetail } from "./useRecipeDetail";

// US-05 AK 2 (issue #6) and US-19 (issue #8), against a mocked API client.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

beforeEach(() => {
  requestMock.mockReset();
});

describe("recipe details (US-05)", () => {
  it("AK 2: loads the recipe with ingredients, quantities and instructions", async () => {
    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);
    const detail = useRecipeDetail(7);

    await detail.load();

    expect(requestMock).toHaveBeenCalledWith("get", "/recipes/{id}", {
      params: { id: 7 },
    });
    expect(detail.recipe.value).toEqual(TOMATENREIS);
    expect(detail.failure.value).toBeNull();
  });

  it("reports a missing recipe with the NOT_FOUND text", async () => {
    requestMock.mockResolvedValueOnce(apiError(404, "NOT_FOUND") as never);
    const detail = useRecipeDetail(99);

    await detail.load();

    expect(detail.recipe.value).toBeNull();
    expect(errorText(detail.failure.value!)).toBe(
      i18n.global.t("errors.code.NOT_FOUND"),
    );
  });
});

describe("delete recipe (US-19)", () => {
  async function loaded() {
    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);
    const detail = useRecipeDetail(7);
    await detail.load();
    requestMock.mockClear();
    return detail;
  }

  it("AK 1: choosing delete asks for confirmation and deletes nothing yet", async () => {
    const detail = await loaded();

    detail.askDelete();

    expect(detail.confirmingDelete.value).toBe(true);
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("AK 2: confirming deletes the recipe through the API", async () => {
    const detail = await loaded();
    requestMock.mockResolvedValueOnce(ok(undefined) as never);
    detail.askDelete();

    const deleted = await detail.confirmDelete();

    expect(deleted).toBe(true);
    expect(requestMock).toHaveBeenCalledExactlyOnceWith(
      "delete",
      "/recipes/{id}",
      { params: { id: 7 } },
    );
    expect(detail.confirmingDelete.value).toBe(false);
  });

  it("AK 3: cancelling keeps the recipe and sends no request", async () => {
    const detail = await loaded();
    detail.askDelete();

    detail.cancelDelete();

    expect(detail.confirmingDelete.value).toBe(false);
    expect(detail.recipe.value).toEqual(TOMATENREIS);
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("does not delete without a prior confirmation request", async () => {
    const detail = await loaded();

    const deleted = await detail.confirmDelete();

    expect(deleted).toBe(false);
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("a failed delete keeps the recipe and reports the failure", async () => {
    const detail = await loaded();
    requestMock.mockResolvedValueOnce({ ok: false, kind: "offline" } as never);
    detail.askDelete();

    const deleted = await detail.confirmDelete();

    expect(deleted).toBe(false);
    expect(detail.recipe.value).toEqual(TOMATENREIS);
    expect(detail.failure.value).toEqual({ kind: "offline" });
  });

  it("AK 1: the confirmation question exists in German", () => {
    expect(i18n.global.te("recipes.delete.confirm")).toBe(true);
  });
});
