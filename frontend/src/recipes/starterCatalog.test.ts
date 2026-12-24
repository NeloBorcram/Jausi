import { describe, expect, it } from "vitest";
import seed from "../../../data/seed/ingredients.csv?raw";
import {
  starterCatalog,
  starterCatalogMessages,
  starterRecipe,
} from "./starterCatalog";

describe("starter recipes", () => {
  it("uses the same unique recipes and canonical ingredient IDs and names in both languages", () => {
    const german = starterCatalog("de");
    const english = starterCatalog("en");
    expect(german.length).toBeGreaterThanOrEqual(7);
    expect(new Set(german.map((recipe) => recipe.id)).size).toBe(german.length);
    expect(english.map((recipe) => recipe.id)).toEqual(
      german.map((recipe) => recipe.id),
    );
    const catalog = new Map(
      seed
        .trim()
        .split(/\r?\n/)
        .slice(1)
        .map((line) => {
          const [id, de, en] = line.split(",");
          return [Number(id), { de, en }];
        }),
    );
    for (const [locale, recipes] of [
      ["de", german],
      ["en", english],
    ] as const) {
      for (const recipe of recipes) {
        expect(recipe.name.trim().length).toBeGreaterThan(0);
        expect(recipe.name.length).toBeLessThanOrEqual(100);
        expect(recipe.instructions.length).toBeGreaterThan(0);
        expect(recipe.instructions.length).toBeLessThanOrEqual(10000);
        expect(recipe.servings).toBeGreaterThan(0);
        expect(recipe.minutes).toBeGreaterThan(0);
        expect(recipe.ingredients.length).toBeGreaterThan(0);
        expect(
          new Set(recipe.ingredients.map((line) => line.ingredientId)).size,
        ).toBe(recipe.ingredients.length);
        for (const line of recipe.ingredients) {
          expect(line.name).toBe(catalog.get(line.ingredientId)?.[locale]);
          expect(line.quantity.length).toBeLessThanOrEqual(50);
        }
      }
    }
    expect(
      english.map((recipe) =>
        recipe.ingredients.map((line) => line.ingredientId),
      ),
    ).toEqual(
      german.map((recipe) =>
        recipe.ingredients.map((line) => line.ingredientId),
      ),
    );
  });

  it("editing a selected recipe does not mutate any later copy", () => {
    const first = starterRecipe("apple-oats", "de")!;
    const expected = starterRecipe("apple-oats", "de");
    first.name = "Changed";
    first.ingredients[0]!.quantity = "999 g";
    first.ingredients.pop();
    expect(starterRecipe("apple-oats", "de")).toEqual(expected);
  });

  it("unknown identifiers cannot load arbitrary input; unknown locale falls back", () => {
    expect(starterRecipe("__proto__", "de")).toBeUndefined();
    expect(starterRecipe(["apple-oats"], "de")).toBeUndefined();
    expect(starterRecipe(null, "de")).toBeUndefined();
    expect(starterCatalog("unknown")).toEqual(starterCatalog("de"));
    expect(starterCatalogMessages("unknown")).toEqual(
      starterCatalogMessages("de"),
    );
    expect(Object.keys(starterCatalogMessages("de"))).toEqual(
      Object.keys(starterCatalogMessages("en")),
    );
  });
});
