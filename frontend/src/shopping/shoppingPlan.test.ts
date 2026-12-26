import { describe, expect, it } from "vitest";
import {
  parseRecipeQuantity,
  recipeItems,
  groupShoppingItems,
} from "./shoppingPlan";
import type { components } from "../api/schema";

describe("structured recipe quantities", () => {
  it.each([
    ["250 g", { amount: 250, unit: "G" }],
    ["1,5 kg", { amount: 1.5, unit: "KG" }],
    ["0.5 l", { amount: 0.5, unit: "L" }],
    ["100 ml", { amount: 100, unit: "ML" }],
    ["6 Stück", { amount: 6, unit: "COUNT" }],
    ["2 Stk.", { amount: 2, unit: "COUNT" }],
    ["3 pieces", { amount: 3, unit: "COUNT" }],
    ["2", { amount: 2, unit: "COUNT" }],
  ] as const)("keeps %s in its declared unit", (value, parsed) => {
    expect(parseRecipeQuantity(value)).toEqual(parsed);
  });

  it.each([
    null,
    "",
    "n. B.",
    "2–3",
    "2-3 g",
    "1/2 l",
    "2 TL",
    "1 EL",
    "1 Packung",
    "0.5",
    "-3 g",
    "2 g extra",
  ])("does not invent a numeric quantity for %s", (value) => {
    expect(parseRecipeQuantity(value)).toBeNull();
  });
});

describe("recipe-to-shopping preview", () => {
  const flour = { ingredientId: 119, name: "Flour", quantity: "250 g" };
  const eggs = { ingredientId: 71, name: "Egg", quantity: "2 Stück" };
  const salt = { ingredientId: 186, name: "Salt", quantity: "to taste" };
  const stock = new Map([[119, 200]]);

  it("keeps need and known stock separate so the server subtracts once", () => {
    const items = recipeItems(
      [flour, eggs, salt],
      new Set([119, 71]),
      stock,
      false,
    );
    expect(items.map(({ ingredientId }) => ingredientId)).toEqual([119, 186]);
    expect(items[0]).toMatchObject({
      ingredientId: 119,
      amount: 250,
      unit: "G",
      stockAmount: 200,
      packSize: 1000,
    });
    expect(items[1]).toMatchObject({
      ingredientId: 186,
      quantityText: "to taste",
    });
    expect(items[1]?.amount ?? null).toBeNull();
  });

  it("adds all ingredients regardless of pantry checks, with canonical ids and no name alias", () => {
    const items = recipeItems(
      [flour, eggs, salt, flour],
      new Set([119, 71]),
      stock,
      true,
    );
    expect(items.map(({ ingredientId }) => ingredientId)).toEqual([
      119, 71, 186,
    ]);
    expect(items[0]).toMatchObject({
      ingredientId: 119,
      amount: 250,
      unit: "G",
      packSize: 1000,
    });
    expect(items[0]?.stockAmount ?? null).toBeNull();
    expect(items[0]?.name ?? null).toBeNull();
    expect(items[1]).toMatchObject({
      ingredientId: 71,
      amount: 2,
      unit: "COUNT",
    });
  });

  it("sends an explicit larger stock snapshot to the calculation and never estimates free text", () => {
    const items = recipeItems(
      [{ ...flour, quantity: "0.5 kg" }, salt],
      new Set([119]),
      new Map([
        [119, 0.6],
        [186, 3],
      ]),
      false,
    );
    expect(items[0]).toMatchObject({
      ingredientId: 119,
      amount: 0.5,
      unit: "KG",
      stockAmount: 0.6,
      packSize: 1,
    });
    expect(items[1]).toMatchObject({
      ingredientId: 186,
      quantityText: "to taste",
    });
    expect(items[1]?.stockAmount ?? null).toBeNull();
  });
});

describe("shopping list aisle grouping", () => {
  type ShoppingItem = components["schemas"]["ShoppingItem"];
  const item = (
    id: number,
    category: ShoppingItem["category"],
    checked = false,
  ): ShoppingItem => ({
    id,
    category,
    checked,
    name: "Item " + id,
    ingredientId: null,
    quantityText: null,
    amount: null,
    unit: null,
    stockAmount: null,
    packSize: null,
    missingAmount: null,
    packages: null,
  });
  it("keeps purchased items out of aisles; last aisle contains nonfood store items", () => {
    const input = [
      item(7, "HOUSEHOLD"),
      item(3, "FROZEN"),
      item(1, "PRODUCE"),
      item(2, "DAIRY", true),
      item(4, "PANTRY"),
      item(6, "PRODUCE"),
      item(8, "DRINKS"),
    ];
    expect(
      groupShoppingItems(input).map(({ category, items }) => [
        category,
        items.map(({ id }) => id),
      ]),
    ).toEqual([
      ["PRODUCE", [1, 6]],
      ["PANTRY", [4]],
      ["DRINKS", [8]],
      ["FROZEN", [3]],
      ["HOUSEHOLD", [7]],
    ]);
    expect(input).toHaveLength(7);
  });
  it("returns no aisle when everything was checked", () => {
    expect(groupShoppingItems([item(1, "SWEETS", true)])).toEqual([]);
  });
});
