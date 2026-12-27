import { describe, expect, it } from "vitest";
import seed from "../../../data/seed/ingredients.csv?raw";
import {
  substitutionsFor,
  suggestedSelections,
  buildVariantDraft,
  reviewIngredients,
  SUBSTITUTION_RULES,
} from "./recipeSubstitutions";
import type { Recipe } from "./types";

const catalog = seed
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => {
    const [id, , name] = line.split(",");
    return { id: Number(id), name: name! };
  });
const recipe: Recipe = {
  id: 8,
  name: "Pasta bolognese",
  servings: 4,
  preparationMinutes: 45,
  ingredients: [
    { ingredientId: 97, name: "Minced meat", quantity: "500 g" },
    { ingredientId: 72, name: "Milk", quantity: "250 ml" },
    { ingredientId: 110, name: "Pasta", quantity: "400 g" },
    { ingredientId: 84, name: "Parmesan", quantity: "40 g" },
    { ingredientId: 71, name: "Egg", quantity: "1" },
  ],
  instructions:
    "Brown minced meat. Add milk. Cook the pasta. Serve with Parmesan.",
};

describe("saved recipe substitution suggestions", () => {
  it("uses only stable seed IDs, not matching names or guessed catalog data", () => {
    const ids = new Set(catalog.map((row) => row.id));
    for (const [source, rule] of SUBSTITUTION_RULES) {
      expect(ids.has(source)).toBe(true);
      for (const option of rule.options) {
        expect(ids.has(option.id)).toBe(true);
        expect(option.id).not.toBe(source);
      }
    }
    const localized = {
      ...recipe,
      ingredients: recipe.ingredients.map((row) => ({
        ...row,
        name: "Any translation",
      })),
    };
    const options = substitutionsFor(localized, "plant", catalog);
    expect(
      options
        .find((row) => row.source.ingredientId === 97)
        ?.options.map((row) => row.id),
    ).toContain(238);
    expect(
      substitutionsFor(
        localized,
        "plant",
        catalog.filter((row) => row.id !== 238),
      )
        .find((row) => row.source.ingredientId === 97)
        ?.options.map((row) => row.id),
    ).not.toContain(238);
  });

  it("offers meat swaps for vegetarian intent, plus dairy swaps for plant intent", () => {
    const vegetarian = substitutionsFor(recipe, "vegetarian", catalog);
    expect(vegetarian.map((row) => row.source.ingredientId)).toContain(97);
    // Cheese can contain animal rennet: no guarantee, and chosen dairy may still be kept.
    expect(vegetarian.map((row) => row.source.ingredientId)).not.toContain(72);
    const plant = substitutionsFor(recipe, "plant", catalog);
    expect(plant.map((row) => row.source.ingredientId)).toEqual([97, 72, 84]);
    expect(
      plant
        .find((row) => row.source.ingredientId === 72)
        ?.options.map((row) => row.id),
    ).toEqual([228, 229, 230]);
    // Eggs and pasta require context; no guessed baking replacement.
    expect(
      reviewIngredients(recipe, "plant").map((row) => row.ingredientId),
    ).toEqual([110, 71]);
  });

  it("the one-click suggestions are deterministic, avoid duplicates and prefer ready-to-use swaps", () => {
    const withCheese = {
      ...recipe,
      ingredients: [
        ...recipe.ingredients,
        { ingredientId: 83, name: "Mozzarella", quantity: "20 g" },
        { ingredientId: 238, name: "Soy mince", quantity: "50 g" },
      ],
    };
    const selection = suggestedSelections(
      withCheese,
      substitutionsFor(withCheese, "plant", catalog),
    );
    expect(selection[97]).not.toBe(238);
    expect(selection[72]).toBe(228);
    expect(selection[84]).toBe(237);
    expect(selection[83]).toBeUndefined();
  });

  it("creates an independent copy preserving unaffected rows and preparation, with no dietary claim", () => {
    const before = JSON.stringify(recipe);
    const result = buildVariantDraft(
      recipe,
      "plant",
      { 97: 238, 72: 228, 84: 243 },
      catalog,
      " – alternative",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.draft.name).toBe("Pasta bolognese – alternative");
    expect(result.draft.servings).toBe(4);
    expect(result.draft.minutes).toBe(45);
    expect(result.draft.instructions).toBe(recipe.instructions);
    expect(
      result.draft.ingredients.map((row) => [row.ingredientId, row.quantity]),
    ).toEqual([
      [238, "500 g"],
      [228, "250 ml"],
      [110, "400 g"],
      [243, ""],
      [71, "1"],
    ]);
    result.draft.ingredients[2]!.quantity = "changed";
    expect(JSON.stringify(recipe)).toBe(before);
  });

  it("rejects unrecognized choices, wrong-mode swaps and duplicates instead of merging free text", () => {
    expect(
      buildVariantDraft(
        recipe,
        "plant",
        { 97: 999 },
        catalog,
        " – alternative",
      ),
    ).toEqual({ ok: false, error: "invalid" });
    expect(
      buildVariantDraft(
        recipe,
        "vegetarian",
        { 72: 228 },
        catalog,
        " – alternative",
      ),
    ).toEqual({ ok: false, error: "invalid" });
    const duplicate = {
      ...recipe,
      ingredients: [
        ...recipe.ingredients,
        { ingredientId: 238, name: "Soy mince", quantity: "50 g" },
      ],
    };
    expect(
      buildVariantDraft(
        duplicate,
        "plant",
        { 97: 238 },
        catalog,
        " – alternative",
      ),
    ).toEqual({ ok: false, error: "duplicate" });
  });

  it("allows explicit manual copy without automatically classifying it or inventing amounts", () => {
    const original = {
      ...recipe,
      name: "X".repeat(100),
      servings: null,
      preparationMinutes: null,
    };
    const result = buildVariantDraft(
      original,
      "vegetarian",
      {},
      catalog,
      " – alternative",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.name.length).toBeLessThanOrEqual(100);
    expect(result.draft.servings).toBeNull();
    expect(result.draft.minutes).toBeNull();
    expect(result.draft.ingredients[0]?.quantity).toBe("500 g");
    expect(result.draft).not.toHaveProperty("diet");
  });
});
