import { describe, expect, it } from "vitest";
import { searchRecipes, splitHighlight } from "./searchRecipes";

const recipes = [
  { recipe: { name: "Apfelstrudel" } },
  { recipe: { name: "Pfannkuchen mit Apfelmus" } },
  { recipe: { name: "Gulasch" } },
];

describe("searchRecipes", () => {
  it("returns everything for an empty or blank query", () => {
    expect(searchRecipes(recipes, "")).toHaveLength(3);
    expect(searchRecipes(recipes, "   ")).toHaveLength(3);
  });

  it("finds names containing the text, ignoring case and surrounding blanks", () => {
    const hits = searchRecipes(recipes, "  APFEL ");
    expect(hits.map((r) => r.recipe.name)).toEqual([
      "Apfelstrudel",
      "Pfannkuchen mit Apfelmus",
    ]);
  });

  it("returns nothing when no name matches", () => {
    expect(searchRecipes(recipes, "pizza")).toEqual([]);
  });
});

describe("splitHighlight", () => {
  it("marks the first match in the name", () => {
    expect(splitHighlight("Apfelstrudel", "FEL")).toEqual([
      { text: "Ap", hit: false },
      { text: "fel", hit: true },
      { text: "strudel", hit: false },
    ]);
  });

  it("returns the whole name unmarked without a match or query", () => {
    expect(splitHighlight("Gulasch", "")).toEqual([
      { text: "Gulasch", hit: false },
    ]);
    expect(splitHighlight("Gulasch", "x")).toEqual([
      { text: "Gulasch", hit: false },
    ]);
  });
});
