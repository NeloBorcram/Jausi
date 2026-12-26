import { describe, expect, it } from "vitest";
import { starterCatalog, starterRecipe } from "./starterCatalog";

describe("everyday meals and independently authored plant-based alternatives", () => {
  it.each(["de", "en"])(
    "adds at least twelve complete meals without replacing the prior ones (%s)",
    (locale) => {
      const recipes = starterCatalog(locale);
      expect(recipes.length).toBeGreaterThanOrEqual(52);
      for (const recipe of recipes.slice(40)) {
        expect(recipe.summary.trim()).not.toBe("");
        expect(recipe.instructions.trim()).not.toBe("");
        expect(recipe.ingredients.every((item) => item.quantity.trim())).toBe(
          true,
        );
        expect(recipe.minutes).toBeLessThanOrEqual(45);
      }
    },
  );

  it.each(["de", "en"])(
    "offers separately editable, complete vegan options with distinct canonical ingredients (%s)",
    (locale) => {
      const pairs = [
        ["minced-meat-tacos", "soy-mince-tacos", 97, 238],
        ["milk-apple-pancakes", "oat-apple-pancakes", 72, 228],
        ["chicken-noodle-pan", "smoked-tofu-noodle-pan", 95, 242],
      ] as const;
      for (const [sourceId, targetId, animalId, plantId] of pairs) {
        const source = starterRecipe(sourceId, locale);
        const target = starterRecipe(targetId, locale);
        expect(source).toBeDefined();
        expect(target).toBeDefined();
        expect(source!.variants).toContainEqual({
          id: targetId,
          name: target!.name,
          diet: "vegan",
        });
        expect(target!.diet).toBe("vegan");
        expect(source!.ingredients.map((item) => item.ingredientId)).toContain(
          animalId,
        );
        expect(target!.ingredients.map((item) => item.ingredientId)).toContain(
          plantId,
        );
        expect(
          target!.ingredients.map((item) => item.ingredientId),
        ).not.toContain(animalId);
        expect(source!.instructions).not.toEqual(target!.instructions);
      }
    },
  );
});
