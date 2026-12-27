import type { CookingRecipe } from "./cookingRecipe";

/** Scale only unambiguous single amounts. Compound measures, ranges, and prose
 * remain unchanged for review: neither preparation nor cooking time is rewritten. */
const AMOUNT =
  /^(\d+(?:[.,]\d+)?|\d+\/\d+|[½⅓⅔¼¾⅛])\s*(g|kg|mg|ml|l|cl|dl|el|tl|tbsp|tsp|cup|cups|stk\.?|stück|pcs\.?|piece|pieces|count)?$/i;
const fractions: Record<string, number> = {
  "½": 1 / 2,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅛": 1 / 8,
};

function numeric(text: string): number {
  if (text.includes("/")) {
    const [numerator, denominator] = text.split("/").map(Number);
    return numerator! / denominator!;
  }
  return fractions[text] ?? Number(text.replace(",", "."));
}

export function projectServings<T extends CookingRecipe>(
  original: T,
  servings: number,
  locale: string,
): { recipe: T; needsReview: boolean } {
  if (
    !original.servings ||
    !Number.isInteger(servings) ||
    servings < 1 ||
    servings > 99 ||
    servings === original.servings
  ) {
    return { recipe: original, needsReview: false };
  }
  let needsReview = false;
  const ingredients = original.ingredients.map((line) => {
    const match = AMOUNT.exec(line.quantity?.trim() ?? "");
    const amount = match ? numeric(match[1]!) : NaN;
    const scaled = (amount * servings) / original.servings!;
    if (
      !match ||
      !Number.isFinite(scaled) ||
      scaled < 0.001 ||
      scaled > 1_000_000
    ) {
      needsReview = true;
      return { ...line };
    }
    const rounded = Math.round(scaled * 1000) / 1000;
    let unit = match[2] ?? "";
    // Fractional bare numbers must remain parseable as a count by shopping.
    if (!unit && !Number.isInteger(rounded))
      unit = locale === "de" ? "Stück" : "pcs";
    const text = new Intl.NumberFormat(locale, {
      useGrouping: false,
      maximumFractionDigits: 3,
    }).format(rounded);
    return { ...line, quantity: [text, unit].filter(Boolean).join(" ") };
  });
  return { recipe: { ...original, servings, ingredients }, needsReview };
}
