import { describe, expect, it } from "vitest";
import { displayGroups } from "./shoppingDisplay";
import type { ShoppingCategory } from "./types";

const rows = [
  { id: 8, name: "Zucchini", category: "PRODUCE", checked: false },
  { id: 2, name: "Bread", category: "BAKERY", checked: false },
  { id: 1, name: "Apple", category: "PRODUCE", checked: true },
] satisfies {
  id: number;
  name: string;
  category: ShoppingCategory;
  checked: boolean;
}[];

describe("shopping presentation", () => {
  it("uses insertion order independent of the input order", () => {
    expect(
      displayGroups(rows, "added", "end", "en").map((g) =>
        g.items.map((i) => i.id),
      ),
    ).toEqual([[2, 8], [1]]);
  });
  it("sorts alphabetically and keeps checked items last", () => {
    expect(
      displayGroups(rows, "alphabetical", "end", "en").map((g) =>
        g.items.map((i) => i.id),
      ),
    ).toEqual([[2, 8], [1]]);
  });
  it("can keep checked rows inside their category", () => {
    expect(
      displayGroups(rows, "category", "category", "en").map((g) =>
        g.items.map((i) => i.id),
      ),
    ).toEqual([[8, 1], [2]]);
  });
  it("marks the checked group as collapsed instead of losing items", () => {
    expect(
      displayGroups(rows, "category", "collapsed", "en").at(-1),
    ).toMatchObject({ collapsed: true, items: [rows[2]] });
  });
});
