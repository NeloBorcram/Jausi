/**
 * The API stores one free text per ingredient (quantity, at most 50 characters). The edit row
 * has two fields for it: amount and unit. The amount is the leading number, also as a decimal
 * (1,5 / 1.5), fraction (1/2, ½), mixed number (1 1/2) or range (2-3); everything after it is the
 * unit. Text without a leading number ("etwas Salz") stays complete in the amount field, which
 * is free text.
 */

/** Amount and unit as the two fields of an ingredient row. */
export type QuantityParts = { amount: string; unit: string };

/** Most characters the API accepts for amount and unit together. */
export const MAX_QUANTITY_LENGTH = 50;

const LEADING_NUMBER =
  /^(\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\/\d+|-\d+(?:[.,]\d+)?)?|[½⅓⅔¼¾⅛])\s*(.*)$/;

export function splitQuantity(quantity: string | null): QuantityParts {
  const text = (quantity ?? "").trim();
  if (text === "") return { amount: "", unit: "" };
  const match = LEADING_NUMBER.exec(text);
  return match
    ? { amount: match[1], unit: match[2].trim() }
    : { amount: text, unit: "" };
}

export function joinQuantity(amount: string, unit: string): string | null {
  const text = [amount.trim(), unit.trim()].filter((part) => part !== "");
  return text.length === 0 ? null : text.join(" ");
}
