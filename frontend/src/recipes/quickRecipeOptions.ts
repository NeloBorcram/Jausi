import type { Ingredient } from "../components/useIngredientSuggestions";
import { quickCandidates } from "../pantry/quickSelection";
import type { PantryItem } from "../pantry/usePantry";

/** A bounded starting set, with every other canonical ingredient still browsable. */
export function quickRecipeOptions(
  catalog: Ingredient[],
  pantry: PantryItem[],
): { pantry: Ingredient[]; common: Ingredient[]; remaining: Ingredient[] } {
  // Selection is presentation state, not a filter: removing entries reflows every chip.
  const used = new Set<number>();
  const available = catalog.filter(({ id }) => {
    if (used.has(id)) return false;
    used.add(id);
    return true;
  });
  const inStock = new Set(
    pantry
      .filter(({ usedUp }) => !usedUp)
      .map(({ ingredientId }) => ingredientId),
  );
  const pantryChoices = available
    .filter(({ id }) => inStock.has(id))
    .slice(0, 8);
  const visible = new Set(pantryChoices.map(({ id }) => id));
  const common = quickCandidates(available, [], "", false)
    .filter(({ id }) => !visible.has(id))
    .slice(0, 12);
  for (const { id } of common) visible.add(id);
  return {
    pantry: pantryChoices,
    common,
    remaining: available.filter(({ id }) => !visible.has(id)),
  };
}
