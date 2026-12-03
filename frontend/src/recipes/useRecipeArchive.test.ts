import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import { errorText, i18n } from "../i18n";
import { EIERREIS, TOMATENREIS, ok } from "./testData";
import { useRecipeArchive } from "./useRecipeArchive";

// US-05 (issue #6): archive loading and empty state, against a mocked API client.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

beforeEach(() => {
  requestMock.mockReset();
});

describe("recipe archive", () => {
  it("AK 1: lists the recipes in the order the API returns them", async () => {
    requestMock.mockResolvedValueOnce(ok([EIERREIS, TOMATENREIS]) as never);
    const archive = useRecipeArchive();
    expect(archive.loading.value).toBe(true);

    await archive.load();

    expect(requestMock).toHaveBeenCalledWith("get", "/recipes");
    expect(archive.recipes.value.map((r) => r.name)).toEqual([
      "Eierreis",
      "Tomatenreis",
    ]);
    expect(archive.loading.value).toBe(false);
    expect(archive.isEmpty.value).toBe(false);
    expect(archive.failure.value).toBeNull();
  });

  it("AK 3: an empty archive is flagged as empty", async () => {
    requestMock.mockResolvedValueOnce(ok([]) as never);
    const archive = useRecipeArchive();

    await archive.load();

    expect(archive.recipes.value).toEqual([]);
    expect(archive.isEmpty.value).toBe(true);
    expect(archive.loading.value).toBe(false);
  });

  it("AK 3: is not 'empty' before loading and not after a failure", async () => {
    requestMock.mockResolvedValueOnce({ ok: false, kind: "offline" } as never);
    const archive = useRecipeArchive();
    expect(archive.isEmpty.value).toBe(false);

    await archive.load();

    expect(archive.isEmpty.value).toBe(false);
    expect(archive.failure.value).toEqual({ kind: "offline" });
    expect(errorText(archive.failure.value!)).toBe("Keine Internetverbindung");
    expect(archive.loading.value).toBe(false);
  });

  it("AK 3: texts 'Noch keine Rezepte' and a tip to create one exist", () => {
    expect(i18n.global.t("recipes.archive.empty")).toBe("Noch keine Rezepte");
    expect(i18n.global.te("recipes.archive.createTip")).toBe(true);
  });
});
