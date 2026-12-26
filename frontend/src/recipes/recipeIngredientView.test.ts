import { describe, expect, it } from "vitest";
import { visibleRecipeIngredients } from "./recipeIngredientView";

const ingredients = [
  { ingredientId: 7 },
  { ingredientId: 1 },
  { ingredientId: 2 },
];
describe("read-only recipe ingredient matching view", () => {
  it("preserves order in the missing-only view", () => {
    expect(
      visibleRecipeIngredients(ingredients, new Set([2, 7]), true),
    ).toEqual([ingredients[0], ingredients[2]]);
  });
  it("does not imply quantities or known absence when data is unknown", () => {
    expect(visibleRecipeIngredients(ingredients, null, true)).toEqual(
      ingredients,
    );
    expect(visibleRecipeIngredients(ingredients, new Set(), true)).toEqual([]);
  });
  it("keeps the complete recipe visible unless explicitly filtering", () => {
    expect(visibleRecipeIngredients(ingredients, new Set([7]), false)).toEqual(
      ingredients,
    );
  });
});
