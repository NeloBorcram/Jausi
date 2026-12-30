import type { starterRecipe } from "./starterCatalog";
import type { Recipe } from "./types";

/** Shared read-only model: saved recipes and curated starter recipes are equally cookable. */
export type CookingRecipe = Omit<Recipe, "id"> & {
  id: number | string;
  variantKind?: "vegetarian" | "vegan";
  summary?: string;
  preparationReview?: string;
};

export function starterForCooking(
  starter: NonNullable<ReturnType<typeof starterRecipe>>,
): CookingRecipe {
  return {
    id: starter.id,
    name: starter.name,
    summary: starter.summary,
    ingredients: starter.ingredients,
    instructions: starter.instructions,
    servings: starter.servings,
    preparationMinutes: starter.minutes,
  };
}
