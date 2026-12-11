import { describe, expect, it } from "vitest";
import { sortRecipesByName } from "./recipeOrder";

// Issue #210: the archive sorts recipe names naturally (numbers by value) in the UI language.

function names(list: string[], locale: string): string[] {
  return sortRecipesByName(
    list.map((name) => ({ name })),
    locale,
  ).map((r) => r.name);
}

for (const locale of ["de", "en"] as const) {
  describe(`sortRecipesByName (${locale})`, () => {
    it("sorts numbers in names by value: Salat 2 before Salat 10", () => {
      expect(
        names(
          ["Salat 10", "Salat 2", "Salat 11", "Salat 1", "Salat 3"],
          locale,
        ),
      ).toEqual(["Salat 1", "Salat 2", "Salat 3", "Salat 10", "Salat 11"]);
    });

    it("ignores upper and lower case", () => {
      expect(
        names(["banane", "Apfel", "Citrus", "apfelmus", "Banane 2"], locale),
      ).toEqual(["Apfel", "apfelmus", "banane", "Banane 2", "Citrus"]);
    });

    it("sorts names with umlauts next to their base letter, not after Z", () => {
      expect(
        names(
          ["Zucchini", "Ölkuchen", "Äsche", "Birne", "Apfel", "Omelett"],
          locale,
        ),
      ).toEqual(["Apfel", "Äsche", "Birne", "Ölkuchen", "Omelett", "Zucchini"]);
    });

    it("sorts leading numbers by value and before letters", () => {
      expect(
        names(
          ["Apfelkuchen", "10-Minuten-Suppe", "2-Eier-Toast", "3 Bohnen"],
          locale,
        ),
      ).toEqual([
        "2-Eier-Toast",
        "3 Bohnen",
        "10-Minuten-Suppe",
        "Apfelkuchen",
      ]);
    });

    it("keeps names with the same prefix together, shorter name first", () => {
      expect(
        names(["Reisauflauf", "Reis 10", "Reis", "Reis 2", "Reis 1"], locale),
      ).toEqual(["Reis", "Reis 1", "Reis 2", "Reis 10", "Reisauflauf"]);
    });

    it("returns a new list and leaves the input unchanged", () => {
      const input = [{ name: "B 10" }, { name: "B 2" }];
      const sorted = sortRecipesByName(input, locale);
      expect(sorted).not.toBe(input);
      expect(input.map((r) => r.name)).toEqual(["B 10", "B 2"]);
    });
  });
}
