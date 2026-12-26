import { describe, expect, it } from "vitest";
import {
  selectStarterRecipes,
  starterCatalog,
  starterRecipe,
} from "./starterCatalog";

const pairs = [
  ["spinach-omelette", "spinach-tofu-scramble"],
  ["tuna-lemon-couscous", "chickpea-lemon-couscous"],
  ["potato-quark", "potato-white-bean-dip"],
  ["minced-meat-bolognese", "lentil-bolognese"],
  ["chili-con-carne", "chili-sin-carne"],
  ["mushroom-cream-pasta", "mushroom-plant-pasta"],
  ["chicken-pepper-rice", "chickpea-pepper-rice"],
] as const;

describe("independent curated alternatives", () => {
  it.each(["de", "en"])(
    "offers complete distinct vegan variants with localised names in %s",
    (locale) => {
      const recipes = starterCatalog(locale);
      expect(recipes.length).toBeGreaterThanOrEqual(40);
      expect(new Set(recipes.map((recipe) => recipe.id)).size).toBe(
        recipes.length,
      );
      for (const [originalId, alternativeId] of pairs) {
        const original = starterRecipe(originalId, locale)!;
        const alternative = starterRecipe(alternativeId, locale)!;
        expect(original.variants).toContainEqual({
          id: alternative.id,
          name: alternative.name,
          diet: "vegan",
        });
        expect(alternative.diet).toBe("vegan");
        expect(
          alternative.ingredients.map((item) => item.ingredientId),
        ).not.toEqual(original.ingredients.map((item) => item.ingredientId));
        expect(alternative.instructions).not.toEqual(original.instructions);
        expect(alternative.instructions.trim()).not.toBe("");
        expect(original.diet).not.toBe("vegan");
        expect(
          selectStarterRecipes(locale, { filter: "vegan" }).map(
            (recipe) => recipe.id,
          ),
        ).toContain(alternativeId);
        expect(
          selectStarterRecipes(locale, { filter: "vegan" }).map(
            (recipe) => recipe.id,
          ),
        ).not.toContain(originalId);
      }
    },
  );

  it("keeps identities and links consistent in both languages and returns independent copies", () => {
    const linkedIds = (locale: string) =>
      starterCatalog(locale).map((recipe) => [
        recipe.id,
        recipe.variants.map((variant) => [variant.id, variant.diet]),
      ]);
    expect(linkedIds("en")).toEqual(linkedIds("de"));
    const original = starterRecipe("spinach-omelette", "en")!;
    const snapshot = starterRecipe("spinach-omelette", "en");
    original.variants[0]!.name = "Changed title";
    original.variants.pop();
    expect(starterRecipe("spinach-omelette", "en")).toEqual(snapshot);
    const alternative = starterRecipe("spinach-tofu-scramble", "en")!;
    const alternativeSnapshot = starterRecipe("spinach-tofu-scramble", "en");
    alternative.ingredients[0]!.quantity = "999";
    alternative.instructions = "Changed instructions";
    expect(starterRecipe("spinach-tofu-scramble", "en")).toEqual(
      alternativeSnapshot,
    );
    expect(starterRecipe("spinach-omelette", "en")).toEqual(snapshot);
  });
});
