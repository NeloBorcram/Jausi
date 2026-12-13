// Stub for the red tests (#241 step 2): the implementation follows in the next step.

/** Amount and unit as the two fields of an ingredient row. */
export type QuantityParts = { amount: string; unit: string };

export function splitQuantity(quantity: string | null): QuantityParts {
  void quantity;
  return { amount: "", unit: "" };
}

export function joinQuantity(amount: string, unit: string): string | null {
  void amount;
  void unit;
  return null;
}
