import { describe, expect, it } from "vitest";
import {
  selectMatchedStarterRecipes,
  selectStarterRecipes,
  starterRecipe,
} from "./starterCatalog";

describe("starter recipe presence matching", () => {
  it("ranks complete recipes first, counts exact canonical IDs, preserves search and diet filtering", () => {
    const porridge = starterRecipe("apple-oats", "en")!;
    const ids = new Set(porridge.ingredients.map((item) => item.ingredientId));
    const snapshot = [...ids];
    const result = selectMatchedStarterRecipes(
      "en",
      { sort: "pantry", filter: "vegan" },
      ids,
    );
    expect(result[0].id).toBe("apple-oats");
    expect(result[0].missingCount).toBe(0);
    expect(result[0].missingIngredients).toEqual([]);
    const sortedCounts = result.map((item) => item.missingCount);
    expect(sortedCounts).toEqual([...sortedCounts].sort((a, b) => a! - b!));
    for (const recipe of result) {
      const missing = recipe.ingredients
        .filter((line) => !ids.has(line.ingredientId))
        .map(({ ingredientId, name }) => ({ ingredientId, name }));
      expect(recipe.missingCount).toBe(missing.length);
      expect(recipe.missingIngredients).toEqual(missing);
      expect(recipe.diet).toBe("vegan");
    }
    expect([...ids]).toEqual(snapshot);
    const searched = selectMatchedStarterRecipes(
      "en",
      { query: "porridge", filter: "vegan", sort: "pantry" },
      ids,
    );
    expect(searched.map((recipe) => recipe.id)).toEqual(["apple-oats"]);
  });

  it("does not claim unknown data is empty or complete, and leaves curated order unchanged", () => {
    const baseline = selectStarterRecipes("de").map(({ id }) => id);
    const unknown = selectMatchedStarterRecipes("de", { sort: "pantry" }, null);
    expect(unknown.map(({ id }) => id)).toEqual(baseline);
    expect(
      unknown.every(
        (x) => x.missingCount === null && x.missingIngredients.length === 0,
      ),
    ).toBe(true);
    const empty = selectMatchedStarterRecipes("de", {}, new Set());
    expect(empty.map(({ id }) => id)).toEqual(baseline);
    expect(empty.every((x) => x.missingCount === x.ingredients.length)).toBe(
      true,
    );
    const en = selectMatchedStarterRecipes("en", {}, new Set());
    expect(en.map((x) => [x.id, x.missingCount])).toEqual(
      empty.map((x) => [x.id, x.missingCount]),
    );
  });
});
