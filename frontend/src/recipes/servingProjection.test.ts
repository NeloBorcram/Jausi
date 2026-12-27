import { describe, expect, it } from "vitest";
import { projectServings } from "./servingProjection";
import type { Recipe } from "./types";

const original: Recipe = {
  id: 21,
  name: "Pancakes",
  servings: 2,
  preparationMinutes: 10,
  instructions: "Mix 250 g and cook.",
  ingredients: [
    { ingredientId: 119, name: "Flour", quantity: "250 g" },
    { ingredientId: 71, name: "Egg", quantity: "1" },
    { ingredientId: 73, name: "Butter", quantity: "1/2 EL" },
    { ingredientId: 72, name: "Milk", quantity: "some" },
    { ingredientId: 1, name: "Tomatoes", quantity: "1 can (400 g)" },
    { ingredientId: 2, name: "Onions", quantity: null },
  ],
};

describe("temporary serving projection", () => {
  it("calculates known amounts without editing the saved recipe or pretending to rewrite cooking instructions", () => {
    const { recipe, needsReview } = projectServings(original, 4, "en");
    expect(recipe.servings).toBe(4);
    expect(recipe.ingredients.map((line) => line.quantity)).toEqual([
      "500 g",
      "2",
      "1 EL",
      "some",
      "1 can (400 g)",
      null,
    ]);
    expect(needsReview).toBe(true);
    expect(recipe.instructions).toBe(original.instructions);
    expect(recipe.preparationMinutes).toBe(10);
    expect(original.servings).toBe(2);
    expect(original.ingredients[0]?.quantity).toBe("250 g");
  });

  it("supports decimal separators and preserves fractional count as a count", () => {
    const small = {
      ...original,
      ingredients: [
        { ingredientId: 71, name: "Egg", quantity: "1" },
        { ingredientId: 72, name: "Milk", quantity: "0,5 l" },
      ],
    };
    expect(
      projectServings(small, 1, "de").recipe.ingredients.map(
        (line) => line.quantity,
      ),
    ).toEqual(["0,5 Stück", "0,25 l"]);
    expect(
      projectServings(small, 1, "en").recipe.ingredients[0]?.quantity,
    ).toBe("0.5 pcs");
  });

  it("does not invent a baseline, scale twice, or accept invalid servings", () => {
    for (const invalid of [0, -1, 100, NaN, 1.5]) {
      expect(projectServings(original, invalid, "en").recipe).toEqual(original);
    }
    const unknown = { ...original, servings: null };
    expect(projectServings(unknown, 4, "en").recipe).toEqual(unknown);
    expect(projectServings(original, 2, "en").recipe).toEqual(original);
  });
});
