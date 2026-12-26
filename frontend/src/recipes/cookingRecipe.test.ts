import { describe, expect, it } from "vitest";
import { starterRecipe } from "./starterCatalog";
import { starterForCooking } from "./cookingRecipe";

describe("cook directly from the starter catalogue", () => {
  it.each(["de", "en"])(
    "preserves the reviewed vegan recipe, ingredients, summary and instructions in %s",
    (locale) => {
      const recipe = starterRecipe("lentil-bolognese", locale)!;
      expect(recipe.diet).toBe("vegan");
      expect(starterForCooking(recipe)).toEqual({
        id: "lentil-bolognese",
        name: recipe.name,
        ingredients: recipe.ingredients,
        instructions: recipe.instructions,
        summary: recipe.summary,
        servings: recipe.servings,
        preparationMinutes: recipe.minutes,
      });
    },
  );
});
