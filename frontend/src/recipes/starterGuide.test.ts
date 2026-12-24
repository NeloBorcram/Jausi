import { describe, expect, it } from "vitest";
import { guidedRecipeControls } from "./starterGuide";
import { selectStarterRecipes } from "./starterCatalog";

describe("optional starter recipe guide", () => {
  it("uses the reviewed default when every question is skipped", () => {
    expect(guidedRecipeControls(undefined, undefined)).toEqual({
      query: "",
      filter: "all",
      sort: "curated",
    });
  });
  it("maps the guide choices to ordinary catalogue controls", () => {
    expect(guidedRecipeControls("vegan", "time")).toEqual({
      query: "",
      filter: "vegan",
      sort: "time",
    });
    expect(guidedRecipeControls("vegetarian", "ingredients")).toEqual({
      query: "",
      filter: "vegetarian",
      sort: "ingredients",
    });
    expect(guidedRecipeControls("all", "time").filter).toBe("all");
  });
  it("only accepts explicit options and never reads profile or arbitrary objects", () => {
    expect(guidedRecipeControls(["vegan"], "__proto__")).toEqual(
      guidedRecipeControls(undefined, undefined),
    );
  });
  it("returns recipes fitting the selected diet in requested order in both locales", () => {
    for (const locale of ["de", "en"]) {
      const recipes = selectStarterRecipes(
        locale,
        guidedRecipeControls("vegan", "ingredients"),
      );
      expect(recipes.length).toBeGreaterThan(0);
      expect(recipes.every((recipe) => recipe.diet === "vegan")).toBe(true);
      expect(recipes.map((recipe) => recipe.ingredients.length)).toEqual(
        recipes
          .map((recipe) => recipe.ingredients.length)
          .sort((a, b) => a - b),
      );
    }
  });
});
