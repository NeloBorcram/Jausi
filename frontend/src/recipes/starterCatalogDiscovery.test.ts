import { describe, expect, it } from "vitest";
import {
  selectStarterRecipes,
  starterCatalog,
  starterCatalogMessages,
} from "./starterCatalog";

describe("starter recipe discovery", () => {
  it("defaults to the curated order without automatic profile filtering", () => {
    expect(selectStarterRecipes("de")).toEqual(starterCatalog("de"));
    expect(starterCatalog("de").length).toBeGreaterThan(8);
  });

  it("finds recipes by name or ingredient in the active language, ignoring case and whitespace", () => {
    const ids = (locale: string, query: string) =>
      selectStarterRecipes(locale, { query }).map((recipe) => recipe.id);
    expect(ids("de", "  PORRIDGE ")).toEqual(["apple-oats"]);
    expect(ids("en", "  porridge ")).toEqual(["apple-oats"]);
    expect(ids("de", "Kichererbsen")).toContain("chickpea-salad");
    expect(ids("en", "chickpeas")).toContain("chickpea-salad");
    expect(ids("de", "no such recipe")).toEqual([]);
  });

  it("shows only recipes of up to 20 minutes or at most six listed ingredients", () => {
    const quick = selectStarterRecipes("de", { filter: "quick" });
    expect(quick.length).toBeGreaterThan(0);
    expect(quick.map((recipe) => recipe.id)).toEqual(
      starterCatalog("de")
        .filter((recipe) => recipe.minutes <= 20)
        .map((recipe) => recipe.id),
    );
    const few = selectStarterRecipes("de", { filter: "few" });
    expect(few.length).toBeGreaterThan(0);
    expect(few.every((recipe) => recipe.ingredients.length <= 6)).toBe(true);
    expect(few).toContainEqual(
      starterCatalog("de").find((recipe) => recipe.id === "apple-oats"),
    );
  });

  it("diet filters are conservative, include vegan meals in vegetarian results, and match across locales", () => {
    for (const locale of ["de", "en"]) {
      const vegan = selectStarterRecipes(locale, { filter: "vegan" });
      const vegetarian = selectStarterRecipes(locale, { filter: "vegetarian" });
      expect(vegan.map(({ id }) => id)).toEqual([
        "apple-oats",
        "lentil-soup",
        "chickpea-salad",
        "potato-carrot-pan",
        "tofu-rice-bowl",
        "tomato-bean-pot",
        "banana-oat-pancakes",
        "spinach-tofu-scramble",
        "chickpea-lemon-couscous",
        "potato-white-bean-dip",
        "lentil-bolognese",
        "chili-sin-carne",
        "mushroom-plant-pasta",
        "chickpea-pepper-rice",
        "peanut-rice-noodles",
        "potato-leek-soup",
        "pumpkin-chickpea-bake",
        "red-lentil-spinach-curry",
        "sweet-potato-beans",
        "white-bean-tomato-toast",
        "coconut-broccoli-rice",
        "apple-carrot-slaw",
        "quinoa-avocado-bean-bowl",
        "carrot-ginger-soup",
        "soy-mince-tacos",
        "oat-apple-pancakes",
        "smoked-tofu-noodle-pan",
        "black-bean-avocado-rice",
        "cauliflower-tahini-wraps",
        "cabbage-potato-skillet",
        "miso-pak-choi-udon",
        "carrot-hummus-bulgur",
        "aubergine-tomato-lentils",
      ]);
      expect(vegan.every((recipe) => recipe.diet === "vegan")).toBe(true);
      expect(vegetarian.every((recipe) => recipe.diet !== null)).toBe(true);
      expect(vegan.map((recipe) => recipe.id)).toContain("tofu-rice-bowl");
      expect(vegan.map((recipe) => recipe.id)).not.toContain(
        "spinach-omelette",
      );
      expect(vegetarian.map((recipe) => recipe.id)).toContain(
        "spinach-omelette",
      );
      expect(vegetarian.map((recipe) => recipe.id)).not.toContain(
        "tuna-lemon-couscous",
      );
      expect(
        vegan.every((recipe) => vegetarian.some(({ id }) => id === recipe.id)),
      ).toBe(true);
    }
    expect(
      selectStarterRecipes("de", { filter: "vegan" }).map(({ id }) => id),
    ).toEqual(
      selectStarterRecipes("en", { filter: "vegan" }).map(({ id }) => id),
    );
  });

  it("sorts by time or ingredient count without changing curated order or tie order", () => {
    const original = starterCatalog("de");
    for (const sort of ["time", "ingredients"]) {
      const sorted = selectStarterRecipes("de", { sort });
      const values = sorted.map((recipe) =>
        sort === "time" ? recipe.minutes : recipe.ingredients.length,
      );
      expect(values).toEqual([...values].sort((a, b) => a - b));
      for (let index = 1; index < sorted.length; index++) {
        if (values[index] === values[index - 1]) {
          expect(
            original.findIndex(({ id }) => id === sorted[index]!.id),
          ).toBeGreaterThan(
            original.findIndex(({ id }) => id === sorted[index - 1]!.id),
          );
        }
      }
    }
    expect(starterCatalog("de")).toEqual(original);
  });

  it("handles unknown controls safely, combines search and filter, and has bilingual control texts", () => {
    expect(
      selectStarterRecipes("de", {
        query: ["porridge"],
        sort: "invalid",
        filter: "__proto__",
      }),
    ).toEqual(starterCatalog("de"));
    expect(
      selectStarterRecipes("de", { query: "Thunfisch", filter: "vegan" }),
    ).toEqual([]);
    expect(Object.keys(starterCatalogMessages("de"))).toEqual(
      Object.keys(starterCatalogMessages("en")),
    );
    expect(starterCatalogMessages("de").empty).toBeTruthy();
    expect(starterCatalogMessages("en").empty).toBeTruthy();
  });
});
