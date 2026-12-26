/** A temporary read-only view, never a recipe edit or shopping list. If the matching is
 * unknown, preserve the complete original list. */
export function visibleRecipeIngredients<T extends { ingredientId: number }>(
  ingredients: readonly T[],
  missingIds: ReadonlySet<number> | null,
  missingOnly: boolean,
): T[] {
  return missingOnly && missingIds !== null
    ? ingredients.filter(({ ingredientId }) => missingIds.has(ingredientId))
    : [...ingredients];
}
