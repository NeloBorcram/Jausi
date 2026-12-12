/**
 * Matching: compares recipes with the current pantry (docs/api.md#matching).
 *
 * Pure function without network, storage or UI (NFR-05, ADR-0005).
 * An ingredient is missing if it belongs to the recipe but is not in the
 * pantry; quantities do not matter. Every given recipe appears exactly once
 * in the result.
 */

export interface MatchingRecipe {
  recipeId: number;
  name: string;
  ingredientIds: number[];
}

export interface MatchingResult {
  recipeId: number;
  name: string;
  missingCount: number;
  missingIngredientIds: number[];
}

/**
 * Computes the missing ingredients and their count per recipe (US-09).
 * `missingCount` equals `missingIngredientIds.length`.
 */
export function computeMatching(
  recipes: MatchingRecipe[],
  pantry: Set<number>,
): MatchingResult[] {
  return recipes.map((recipe) => {
    // The Set removes duplicate ingredient IDs; the recipe's order is kept.
    const missing = [...new Set(recipe.ingredientIds)].filter(
      (ingredientId) => !pantry.has(ingredientId),
    );
    return {
      recipeId: recipe.recipeId,
      name: recipe.name,
      missingCount: missing.length,
      missingIngredientIds: missing,
    };
  });
}
