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

/** Exact ingredient presence, independent of recipe identity, quantities and text. */
export function missingIngredientIds(
  ingredientIds: readonly number[],
  pantry: ReadonlySet<number>,
): number[] {
  // The Set removes duplicate ingredient IDs; the recipe's order is kept.
  return [...new Set(ingredientIds)].filter((id) => !pantry.has(id));
}

/**
 * Computes the missing ingredients and their count per recipe (US-09).
 * `missingCount` equals `missingIngredientIds.length`.
 */
export function computeMatching(
  recipes: MatchingRecipe[],
  pantry: ReadonlySet<number>,
): MatchingResult[] {
  return recipes.map((recipe) => {
    const missing = missingIngredientIds(recipe.ingredientIds, pantry);
    return {
      recipeId: recipe.recipeId,
      name: recipe.name,
      missingCount: missing.length,
      missingIngredientIds: missing,
    };
  });
}
