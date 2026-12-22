import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import { errorText, i18n } from "../i18n";
import type { Recipe } from "../recipes/types";
import { apiError, ok } from "../recipes/testData";
import { useArchiveMatching, useRecipeMatching } from "./useMatching";

// US-08 (issue #9) and US-09 (issue #10): matching in the archive and in the
// recipe detail, against a mocked API client.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const REIS = { ingredientId: 108, name: "Reis" };
const TOMATE = { ingredientId: 1, name: "Tomate" };
const EI = { ingredientId: 55, name: "Ei" };

function recipe(
  id: number,
  name: string,
  ingredients: { ingredientId: number; name: string; quantity?: string }[],
): Recipe {
  return {
    id,
    name,
    ingredients: ingredients.map((i) => ({ quantity: null, ...i })),
    instructions: "Kochen.",
  } as Recipe;
}

const TOMATENREIS = recipe(7, "Tomatenreis", [REIS, TOMATE]);
const EIERREIS = recipe(8, "Eierreis", [REIS, EI]);

type Stored = {
  recipes: Recipe[];
  pantry: { ingredientId: number; name: string; usedUp?: true }[];
};
let stored: Stored;
let pantryResult: unknown;

beforeEach(() => {
  stored = { recipes: [], pantry: [] };
  pantryResult = null;
  requestMock.mockReset();
  requestMock.mockImplementation((async (
    _method: string,
    path: string,
    opts?: { params?: { id: number } },
  ) => {
    if (path === "/recipes") return ok(stored.recipes);
    if (path === "/recipes/{id}") {
      const found = stored.recipes.find((r) => r.id === opts?.params?.id);
      return found ? ok(found) : apiError(404, "NOT_FOUND");
    }
    if (path === "/pantry") return pantryResult ?? ok(stored.pantry);
    throw new Error(`unexpected request ${path}`);
  }) as never);
});

describe("US-08 fully matching recipes in the archive", () => {
  it("AK 1: the filter keeps only Tomatenreis when the pantry holds Reis and Tomate", async () => {
    stored = { recipes: [EIERREIS, TOMATENREIS], pantry: [REIS, TOMATE] };
    const matching = useArchiveMatching();
    await matching.load();

    expect(matching.fullyMatchingOnly.value).toBe(false);
    expect(matching.visible.value.map((m) => m.recipe.name)).toEqual([
      "Eierreis",
      "Tomatenreis",
    ]);

    matching.fullyMatchingOnly.value = true;

    expect(matching.visible.value.map((m) => m.recipe.name)).toEqual([
      "Tomatenreis",
    ]);
    expect(matching.noFullMatch.value).toBe(false);
  });

  it("AK 1: requests the full recipes and the pantry", async () => {
    await useArchiveMatching().load();

    expect(requestMock).toHaveBeenCalledWith("get", "/recipes");
    expect(requestMock).toHaveBeenCalledWith("get", "/pantry");
  });

  it("AK 2: quantities are ignored, Reis in the pantry counts for '500 g Reis'", async () => {
    stored = {
      recipes: [recipe(1, "Reisgericht", [{ ...REIS, quantity: "500 g" }])],
      pantry: [REIS],
    };
    const matching = useArchiveMatching();
    await matching.load();
    matching.fullyMatchingOnly.value = true;

    expect(matching.items.value[0].missingCount).toBe(0);
    expect(matching.visible.value.map((m) => m.recipe.name)).toEqual([
      "Reisgericht",
    ]);
  });

  it("a used-up ingredient counts as missing (US-03 AK 3)", async () => {
    stored = {
      recipes: [TOMATENREIS],
      pantry: [REIS, { ...TOMATE, usedUp: true }],
    };
    const matching = useArchiveMatching();
    await matching.load();

    expect(matching.items.value[0].missingCount).toBe(1);
  });

  it("AK 3: no recipe matches fully, so the filtered list is empty and the hint flag is set", async () => {
    stored = { recipes: [EIERREIS, TOMATENREIS], pantry: [REIS] };
    const matching = useArchiveMatching();
    await matching.load();
    expect(matching.noFullMatch.value).toBe(false);

    matching.fullyMatchingOnly.value = true;

    expect(matching.visible.value).toEqual([]);
    expect(matching.noFullMatch.value).toBe(true);
  });

  it("AK 3: the hint appears only with the filter on, not for an empty archive", async () => {
    const matching = useArchiveMatching();
    await matching.load();
    matching.fullyMatchingOnly.value = true;

    expect(matching.archiveEmpty.value).toBe(true);
    expect(matching.noFullMatch.value).toBe(false);
  });

  it("AK 3: with an empty pantry no recipe matches fully", async () => {
    stored = { recipes: [EIERREIS, TOMATENREIS], pantry: [] };
    const matching = useArchiveMatching();
    await matching.load();
    matching.fullyMatchingOnly.value = true;

    expect(matching.items.value.map((m) => m.missingCount)).toEqual([2, 2]);
    expect(matching.visible.value).toEqual([]);
    expect(matching.noFullMatch.value).toBe(true);
  });

  it("keeps the archive order with and without the filter", async () => {
    const a = recipe(1, "Alpha", [REIS]);
    const b = recipe(2, "Beta", [EI]);
    const c = recipe(3, "Gamma", [REIS]);
    stored = { recipes: [a, b, c], pantry: [REIS] };
    const matching = useArchiveMatching();
    await matching.load();

    expect(matching.items.value.map((m) => m.recipe.id)).toEqual([1, 2, 3]);
    matching.fullyMatchingOnly.value = true;
    expect(matching.visible.value.map((m) => m.recipe.id)).toEqual([1, 3]);
  });

  it("is not 'no full match' before the archive was loaded", () => {
    const matching = useArchiveMatching();
    matching.fullyMatchingOnly.value = true;

    expect(matching.visible.value).toEqual([]);
    expect(matching.noFullMatch.value).toBe(false);
    expect(matching.archiveEmpty.value).toBe(false);
  });

  it("the filter label and the empty hint exist in German", () => {
    const { t } = i18n.global;
    expect(t("matching.filterFullyMatching")).toBe(
      "Nur Rezepte mit allen Zutaten",
    );
    expect(t("matching.noFullMatch")).toBe(
      "Keine Rezepte mit allen Zutaten vorhanden",
    );
  });
});

describe("US-09 missing ingredients", () => {
  it("AK 3: archive rows carry 'alles da' for Tomatenreis and '1 fehlt' for Eierreis without opening them", async () => {
    stored = { recipes: [EIERREIS, TOMATENREIS], pantry: [REIS, TOMATE] };
    const matching = useArchiveMatching();
    await matching.load();

    const byName = Object.fromEntries(
      matching.items.value.map((m) => [m.recipe.name, m]),
    );
    expect(byName["Tomatenreis"].missingCount).toBe(0);
    expect(byName["Eierreis"].missingCount).toBe(1);
    expect(byName["Eierreis"].missingIngredients.map((i) => i.name)).toEqual([
      "Ei",
    ]);
  });

  it("AK 3: the texts 'alles da' and '1 fehlt' exist, with plural", () => {
    const { t } = i18n.global;
    expect(t("matching.allThere")).toBe("alles da");
    expect(t("matching.missingCount", { count: 1 }, 1)).toBe("1 fehlt");
    expect(t("matching.missingCount", { count: 2 }, 2)).toBe("2 fehlen");
  });

  it("AK 1: opening Eierreis shows exactly Ei as missing", async () => {
    stored = { recipes: [EIERREIS, TOMATENREIS], pantry: [REIS] };
    const matching = useRecipeMatching(8);
    await matching.load();

    expect(requestMock).toHaveBeenCalledWith("get", "/recipes/{id}", {
      params: { id: 8 },
    });
    expect(matching.matched.value?.missingIngredients).toEqual([EI]);
    expect(matching.matched.value?.missingCount).toBe(1);
    expect(matching.allPresent.value).toBe(false);
  });

  it("AK 2: Tomatenreis with all ingredients in the pantry is 'all present'", async () => {
    stored = { recipes: [TOMATENREIS], pantry: [REIS, TOMATE] };
    const matching = useRecipeMatching(7);
    await matching.load();

    expect(matching.matched.value?.missingIngredients).toEqual([]);
    expect(matching.allPresent.value).toBe(true);
  });

  it("AK 2: the texts 'Alle Zutaten vorhanden – Mengen nicht geprüft' and 'Fehlende Zutaten' exist", () => {
    const { t } = i18n.global;
    expect(t("matching.allPresent")).toBe(
      "Alle Zutaten vorhanden – Mengen nicht geprüft",
    );
    expect(t("matching.missingIngredients")).toBe("Fehlende Zutaten");
  });

  it("with an empty pantry every ingredient of the recipe is missing", async () => {
    stored = { recipes: [TOMATENREIS], pantry: [] };
    const matching = useRecipeMatching(7);
    await matching.load();

    expect(matching.matched.value?.missingIngredients).toEqual([REIS, TOMATE]);
    expect(matching.allPresent.value).toBe(false);
  });

  it("#184: takes a recipe loaded by the caller without requesting it again", async () => {
    stored = { recipes: [EIERREIS], pantry: [REIS] };
    const matching = useRecipeMatching(8);
    await matching.load(
      Promise.resolve({ data: EIERREIS, savedAt: null, failure: null }),
    );

    expect(requestMock).not.toHaveBeenCalledWith(
      "get",
      "/recipes/{id}",
      expect.anything(),
    );
    expect(matching.matched.value?.missingIngredients).toEqual([EI]);
  });

  it("#184: a failed recipe load of the caller surfaces as failure and shows no matching", async () => {
    const matching = useRecipeMatching(99);
    await matching.load(
      Promise.resolve({
        data: null,
        savedAt: null,
        failure: { kind: "offline" },
      }),
    );

    expect(matching.matched.value).toBeNull();
    expect(matching.failure.value?.kind).toBe("offline");
  });

  it("an unknown recipe id surfaces the error and shows no matching", async () => {
    const matching = useRecipeMatching(99);
    await matching.load();

    expect(matching.matched.value).toBeNull();
    expect(matching.failure.value?.kind).toBe("error");
    expect(matching.allPresent.value).toBe(false);
  });
});

describe("US-05 archive loading and empty state", () => {
  it("AK 1: lists the recipes of GET /recipes in their order and ends loading", async () => {
    stored = { recipes: [EIERREIS, TOMATENREIS], pantry: [] };
    const archive = useArchiveMatching();
    expect(archive.loading.value).toBe(true);

    await archive.load();

    expect(requestMock).toHaveBeenCalledWith("get", "/recipes");
    expect(archive.items.value.map((m) => m.recipe.name)).toEqual([
      "Eierreis",
      "Tomatenreis",
    ]);
    expect(archive.loading.value).toBe(false);
    expect(archive.archiveEmpty.value).toBe(false);
    expect(archive.failure.value).toBeNull();
  });

  it("AK 3: an empty archive is flagged as empty", async () => {
    const archive = useArchiveMatching();

    await archive.load();

    expect(archive.items.value).toEqual([]);
    expect(archive.archiveEmpty.value).toBe(true);
    expect(archive.loading.value).toBe(false);
  });

  it("AK 3: is not 'empty' after a failed load; the failure is shown as text", async () => {
    requestMock.mockImplementation((async (_m: string, path: string) =>
      path === "/recipes" ? { ok: false, kind: "offline" } : ok([])) as never);
    const archive = useArchiveMatching();

    await archive.load();

    expect(archive.archiveEmpty.value).toBe(false);
    expect(archive.failure.value).toEqual({ kind: "offline" });
    expect(errorText(archive.failure.value!)).toBe("Offline");
  });

  it("AK 3: texts 'Noch keine Rezepte' and a tip to create one exist", () => {
    expect(i18n.global.t("recipes.archive.empty")).toBe("Noch keine Rezepte");
    expect(i18n.global.te("recipes.archive.createTip")).toBe(true);
  });
});

describe("pantry unavailable", () => {
  it("archive: offline pantry claims nothing wrong, error is surfaced, filter hides nothing", async () => {
    stored = { recipes: [EIERREIS, TOMATENREIS], pantry: [] };
    pantryResult = { ok: false, kind: "offline" };
    const matching = useArchiveMatching();
    await matching.load();

    expect(matching.failure.value).toEqual({ kind: "offline" });
    expect(errorText(matching.failure.value!)).toBe("Offline");
    expect(matching.items.value.map((m) => m.missingCount)).toEqual([
      null,
      null,
    ]);
    expect(
      matching.items.value.every((m) => m.missingIngredients.length === 0),
    ).toBe(true);

    matching.fullyMatchingOnly.value = true;
    expect(matching.visible.value.map((m) => m.recipe.name)).toEqual([
      "Eierreis",
      "Tomatenreis",
    ]);
    expect(matching.noFullMatch.value).toBe(false);
  });

  it("archive: a pantry server error is surfaced as error", async () => {
    stored = { recipes: [EIERREIS], pantry: [] };
    pantryResult = apiError(500, "UNKNOWN");
    const matching = useArchiveMatching();
    await matching.load();

    expect(matching.failure.value?.kind).toBe("error");
    expect(matching.items.value[0].missingCount).toBeNull();
  });

  it("archive: a failing archive request is surfaced and the list stays empty", async () => {
    requestMock.mockImplementation((async (_m: string, path: string) =>
      path === "/recipes" ? { ok: false, kind: "offline" } : ok([])) as never);
    const matching = useArchiveMatching();
    await matching.load();

    expect(matching.failure.value).toEqual({ kind: "offline" });
    expect(matching.items.value).toEqual([]);
    expect(matching.loading.value).toBe(false);
  });

  it("detail: offline pantry shows no missing ingredients and not 'all present'", async () => {
    stored = { recipes: [EIERREIS], pantry: [] };
    pantryResult = { ok: false, kind: "offline" };
    const matching = useRecipeMatching(8);
    await matching.load();

    expect(matching.failure.value).toEqual({ kind: "offline" });
    expect(matching.matched.value?.missingCount).toBeNull();
    expect(matching.matched.value?.missingIngredients).toEqual([]);
    expect(matching.allPresent.value).toBe(false);
  });

  it("recovers after a reload once the pantry is reachable", async () => {
    stored = { recipes: [EIERREIS], pantry: [REIS, EI] };
    pantryResult = { ok: false, kind: "offline" };
    const matching = useArchiveMatching();
    await matching.load();
    pantryResult = null;
    await matching.load();

    expect(matching.failure.value).toBeNull();
    expect(matching.items.value[0].missingCount).toBe(0);
  });
});
