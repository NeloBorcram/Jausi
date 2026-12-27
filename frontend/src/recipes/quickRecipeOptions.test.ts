import { describe, expect, it } from "vitest";
import { quickRecipeOptions } from "./quickRecipeOptions";

const ingredient = (id: number, name = "Ingredient " + id) => ({ id, name });

describe("quick recipe picker suggestions", () => {
  it("uses catalog identity and name, keeps pantry and common groups distinct, keeps selected choices in place and excludes duplicates", () => {
    const rice = ingredient(108, "Rice");
    const eggs = ingredient(71, "Egg");
    const tomato = ingredient(1, "Tomato");
    const uncommon = ingredient(999);
    const options = quickRecipeOptions(
      [rice, eggs, tomato, uncommon, { ...rice, name: "Duplicate name" }],
      [
        { ingredientId: rice.id, name: "Stale name", usedUp: false },
        { ingredientId: eggs.id, name: "Egg", usedUp: true },
        { ingredientId: 1000, name: "Not in catalog", usedUp: false },
      ],
    );
    expect(options).toEqual({
      pantry: [rice],
      common: [eggs, tomato],
      remaining: [uncommon],
    });
  });

  it("keeps all catalog IDs in deterministic groups rather than re-filling choices", () => {
    const catalog = [
      ingredient(108),
      ingredient(71),
      ingredient(1),
      ingredient(999),
    ];
    const stock = [{ ingredientId: 108, name: "Rice", usedUp: false }];
    expect(quickRecipeOptions(catalog, stock)).toEqual({
      pantry: [catalog[0]],
      common: [catalog[1], catalog[2]],
      remaining: [catalog[3]],
    });
  });

  it("shows a compact pantry group with other pantry items still browsable", () => {
    const catalog = Array.from({ length: 10 }, (_, index) =>
      ingredient(1000 + index),
    );
    const options = quickRecipeOptions(
      catalog,
      catalog.map(({ id, name }) => ({
        ingredientId: id,
        name,
        usedUp: false,
      })),
    );
    expect(options.pantry).toEqual(catalog.slice(0, 8));
    expect(options.common).toEqual([]);
    expect(options.remaining).toEqual(catalog.slice(8));
  });

  it("allows a user to browse every canonical ingredient without having a pantry", () => {
    const uncommon = ingredient(999);
    const common = ingredient(108);
    expect(quickRecipeOptions([uncommon, common], [])).toEqual({
      pantry: [],
      common: [common],
      remaining: [uncommon],
    });
  });
});
