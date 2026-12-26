import {
  shoppingCategories,
  type RecipeLine,
  type ShoppingCategory,
  type ShoppingItem,
  type ShoppingItemInput,
  type ShoppingUnit,
} from "./types";

/** Free-text recipe quantities remain useful; never guess densities or package sizes. */
export function parseRecipeQuantity(
  value: string | null,
): { amount: number; unit: ShoppingUnit } | null {
  const match =
    /^(\d+(?:[.,]\d{1,3})?)\s*(g|kg|ml|l|stk\.?|stück|pcs\.?|piece|pieces|count)?$/i.exec(
      value?.trim() ?? "",
    );
  if (!match) return null;
  const amount = Number(match[1]!.replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const label = match[2]?.toLowerCase();
  if (!label && !Number.isInteger(amount)) return null;
  const unit: ShoppingUnit =
    label === "g"
      ? "G"
      : label === "kg"
        ? "KG"
        : label === "ml"
          ? "ML"
          : label === "l"
            ? "L"
            : "COUNT";
  const factor = unit === "KG" || unit === "L" ? 1000 : 1;
  if (amount * factor > 1_000_000_000) return null;
  return { amount, unit };
}

/** Aisle hints for existing, stable catalog IDs. They are editable in the list,
 * not intrinsic categories for all possible ingredients or pack sizes. */
export function categoryForIngredient(id: number): ShoppingCategory {
  if (
    (id >= 1 && id <= 68 && id !== 18) ||
    [225, 259, 260, 261, 265].includes(id)
  )
    return "PRODUCE";
  if ((id >= 71 && id <= 90) || (id >= 228 && id <= 235) || id === 237)
    return "DAIRY";
  if ((id >= 91 && id <= 107) || id === 227) return "MEAT_FISH";
  if ((id >= 123 && id <= 126) || id === 252) return "BAKERY";
  if ([144, 145, 224].includes(id)) return "SWEETS";
  if ([214, 215, 216, 222, 223].includes(id)) return "DRINKS";
  if (
    (id >= 108 && id <= 122) ||
    (id >= 127 && id <= 226) ||
    (id >= 236 && id <= 258) ||
    [18, 69, 70, 262, 263, 264].includes(id)
  )
    return "PANTRY";
  return "OTHER";
}

/** Nominal, editable pack suggestion for ordinary flour only. */
function flourPack(ingredientId: number, unit: ShoppingUnit) {
  if (ingredientId !== 119) return undefined;
  if (unit === "G") return 1000;
  if (unit === "KG") return 1;
  return undefined;
}

/** One list's demand always carries the full numeric quantity and one explicit
 * stock snapshot, not an already-subtracted amount. The server aggregates demand. */
export function recipeItems(
  ingredients: readonly RecipeLine[],
  haveEnough: ReadonlySet<number>,
  stock: ReadonlyMap<number, number>,
  all: boolean,
): ShoppingItemInput[] {
  const seen = new Set<number>();
  const result: ShoppingItemInput[] = [];
  for (const ingredient of ingredients) {
    const { ingredientId, quantity } = ingredient;
    if (seen.has(ingredientId)) continue;
    seen.add(ingredientId);
    const parsed = parseRecipeQuantity(quantity);
    const knownStock = all || !parsed ? undefined : stock.get(ingredientId);
    if (!all && haveEnough.has(ingredientId) && knownStock === undefined)
      continue;
    const base = {
      ingredientId,
      category: categoryForIngredient(ingredientId),
    };
    if (!parsed) {
      result.push({ ...base, quantityText: quantity });
      continue;
    }
    const packSize = flourPack(ingredientId, parsed.unit);
    result.push({
      ...base,
      ...parsed,
      ...(knownStock === undefined ? {} : { stockAmount: knownStock }),
      ...(packSize === undefined ? {} : { packSize }),
    });
  }
  return result;
}

export function groupShoppingItems(
  items: readonly ShoppingItem[],
): { category: ShoppingCategory; items: ShoppingItem[] }[] {
  return shoppingCategories.flatMap((category) => {
    const group = items.filter(
      (item) => item.category === category && !item.checked,
    );
    return group.length ? [{ category, items: group }] : [];
  });
}
