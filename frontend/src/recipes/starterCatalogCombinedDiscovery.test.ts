import { describe, expect, it } from "vitest";
import {
  selectMatchedStarterRecipes,
  selectStarterRecipes,
  starterCatalog,
} from "./starterCatalog";

describe("combined starter catalogue discovery", () => {
  it.each([
    ["de", "Kichererbsen Zitrone"],
    ["en", "chickpeas lemon"],
  ])(
    "finds ingredients supplied together in %s, in any order",
    (locale, query) => {
      const ids = (value: string) =>
        selectStarterRecipes(locale, { query: value }).map(({ id }) => id);

      const words = query.split(" ");
      const expected = ids(words[0]!).filter((id) =>
        ids(words[1]!).includes(id),
      );
      expect(expected).toContain("chickpea-lemon-couscous");
      expect(ids(query)).toEqual(expected);
      expect(ids(`  ${words[1]},   ${words[0]}  `)).toEqual(expected);
      expect(ids(`${query} impossible-ingredient-xyz`)).toEqual([]);
    },
  );

  it("finds German umlaut names without a special keyboard", () => {
    const ids = (query: string) =>
      selectStarterRecipes("de", { query }).map(({ id }) => id);
    expect(ids("Olivenöl")).toContain("tomato-pasta");
    expect(ids("olivenol")).toEqual(ids("Olivenöl"));
    expect(ids("olivenoel")).toEqual(ids("Olivenöl"));
  });

  it.each(["de", "en"])(
    "can combine diet, the quick and few constraints, and pantry sorting in %s",
    (locale) => {
      const expected = starterCatalog(locale).filter(
        ({ diet, minutes, ingredients }) =>
          diet === "vegan" && minutes <= 20 && ingredients.length <= 6,
      );
      expect(expected.length).toBeGreaterThan(1);
      const query = { filter: "vegan", quickOnly: true, fewOnly: true };
      expect(selectStarterRecipes(locale, query)).toEqual(expected);
      expect(selectStarterRecipes(locale, { ...query, query: "tuna" })).toEqual(
        [],
      );

      const pantry = new Set(
        expected[0]!.ingredients.map(({ ingredientId }) => ingredientId),
      );
      const matches = selectMatchedStarterRecipes(
        locale,
        { ...query, sort: "pantry" },
        pantry,
      );
      expect(matches.map(({ id }) => id).sort()).toEqual(
        expected.map(({ id }) => id).sort(),
      );
      expect(matches[0]!.missingCount).toBe(0);
    },
  );

  it("accepts only explicit boolean constraints, not truthy unexpected input", () => {
    const baseline = selectStarterRecipes("de");
    const options = { quickOnly: "false", fewOnly: ["true"] };
    expect(selectStarterRecipes("de", options)).toEqual(baseline);
  });
});
