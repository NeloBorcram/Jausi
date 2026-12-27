import type { components } from "../api/schema";
import { request } from "../api/client";
import type { Ingredient } from "../components/useIngredientSuggestions";
import { categoryForIngredient } from "./shoppingPlan";

export type ShoppingSuggestion = components["schemas"]["ShoppingHistoryItem"];

export function mergeShoppingSuggestions(
  history: readonly ShoppingSuggestion[],
  catalog: readonly Ingredient[],
): ShoppingSuggestion[] {
  const names = new Set<string>();
  const ids = new Set<number>();
  const result: ShoppingSuggestion[] = [];
  for (const item of [
    ...history,
    ...catalog.map(({ id, name }) => ({
      ingredientId: id,
      name,
      category: categoryForIngredient(id),
      uses: 0,
    })),
  ]) {
    const key = item.name.trim().toLocaleLowerCase();
    if (
      names.has(key) ||
      (item.ingredientId !== null && ids.has(item.ingredientId))
    )
      continue;
    names.add(key);
    if (item.ingredientId !== null) ids.add(item.ingredientId);
    result.push(item);
    if (result.length === 12) break;
  }
  return result;
}

/** Independent fallbacks: the user can still add free text if either search fails. */
export async function searchShoppingSuggestions(
  search: string,
): Promise<ShoppingSuggestion[]> {
  const [history, catalog] = await Promise.all([
    request("get", "/shopping-history", { query: { search } }).catch(
      () => null,
    ),
    request("get", "/ingredients", { query: { search } }).catch(() => null),
  ]);
  return mergeShoppingSuggestions(
    history?.ok ? history.data : [],
    catalog?.ok ? catalog.data : [],
  );
}
