import type { Ingredient } from "../components/useIngredientSuggestions";
import type { PantryItem } from "./usePantry";

// Common choices inspired by the project's demo; Gouda is a concrete catalog cheese.
const commonIds = new Set([108, 1, 3, 71, 119, 72, 110, 87, 2, 7, 24, 73]);

export function quickCandidates(
  catalog: Ingredient[],
  pantry: PantryItem[],
  query: string,
  all: boolean,
): Ingredient[] {
  const present = new Set(
    pantry.filter((item) => !item.usedUp).map((item) => item.ingredientId),
  );
  const term = query.trim().toLocaleLowerCase();
  return catalog.filter(
    ({ id, name }) =>
      !present.has(id) &&
      (term
        ? name.toLocaleLowerCase().includes(term)
        : all || commonIds.has(id)),
  );
}

/** Only acknowledged writes or already-present/invalid choices are settled.
 * Stop before the next write on any failure; no rollback of successful writes.
 */
export async function saveQuickSelection(
  selected: number[],
  catalog: Ingredient[],
  allowed: () => boolean,
  present: (id: number) => boolean,
  save: (ingredient: Ingredient) => Promise<boolean>,
  settled: (id: number) => void,
): Promise<boolean> {
  const entries = new Map(
    catalog.map((ingredient) => [ingredient.id, ingredient]),
  );
  for (const id of new Set(selected)) {
    if (!allowed()) return false;
    const ingredient = entries.get(id);
    if (ingredient && !present(id) && !(await save(ingredient))) return false;
    settled(id);
  }
  return true;
}
