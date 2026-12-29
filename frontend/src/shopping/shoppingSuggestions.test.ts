import { describe, expect, it } from "vitest";
import { mergeShoppingSuggestions } from "./shoppingSuggestions";

describe("quick-add shopping suggestions", () => {
  it("keeps historical items first and preserves category and canonical IDs", () => {
    const result = mergeShoppingSuggestions(
      [
        {
          ingredientId: null,
          name: "Toast Bread",
          category: "BAKERY",
          uses: 3,
        },
        { ingredientId: 1, name: "Tomato", category: "PRODUCE", uses: 1 },
      ],
      [
        { id: 1, name: "Tomato" },
        { id: 124, name: "Toast bread" },
        { id: 88, name: "Tofu" },
      ],
    );
    expect(result.map(({ name }) => name)).toEqual([
      "Toast Bread",
      "Tomato",
      "Tofu",
    ]);
    expect(result[0]).toMatchObject({ category: "BAKERY", ingredientId: null });
    expect(result[1]).toMatchObject({ ingredientId: 1, uses: 1 });
  });
  it("caps suggestion results and still supports a catalog with no history", () => {
    const result = mergeShoppingSuggestions(
      [],
      Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: "Item " + i })),
    );
    expect(result).toHaveLength(12);
    expect(result[0]).toMatchObject({ ingredientId: 1, uses: 0 });
  });
});
