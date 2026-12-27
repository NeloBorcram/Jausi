import type { components } from "../api/schema";

export type ShoppingMemberState = components["schemas"]["ShoppingMemberState"];
export type ShoppingListSummary = components["schemas"]["ShoppingListSummary"];
export type ShoppingList = components["schemas"]["ShoppingList"];
export type ShoppingItem = components["schemas"]["ShoppingItem"];
export type ShoppingFavorite = components["schemas"]["ShoppingFavorite"];
export type ShoppingItemInput = components["schemas"]["ShoppingItemInput"];
export type ShoppingItemEdit = components["schemas"]["ShoppingItemEdit"];
export type ShoppingCategory = components["schemas"]["ShoppingCategory"];
export type ShoppingUnit = NonNullable<ShoppingItemInput["unit"]>;
export type RecipeLine = components["schemas"]["RecipeIngredient"];

export const shoppingCategories = [
  "PRODUCE",
  "BAKERY",
  "DAIRY",
  "MEAT_FISH",
  "PANTRY",
  "SWEETS",
  "DRINKS",
  "FROZEN",
  "HOUSEHOLD",
  "OTHER",
] as const satisfies readonly ShoppingCategory[];

export const categoryKeys = {
  PRODUCE: "shopping.categories.PRODUCE",
  BAKERY: "shopping.categories.BAKERY",
  DAIRY: "shopping.categories.DAIRY",
  MEAT_FISH: "shopping.categories.MEAT_FISH",
  PANTRY: "shopping.categories.PANTRY",
  SWEETS: "shopping.categories.SWEETS",
  DRINKS: "shopping.categories.DRINKS",
  FROZEN: "shopping.categories.FROZEN",
  HOUSEHOLD: "shopping.categories.HOUSEHOLD",
  OTHER: "shopping.categories.OTHER",
} as const satisfies Record<ShoppingCategory, string>;

export const unitKeys = {
  G: "shopping.units.G",
  KG: "shopping.units.KG",
  ML: "shopping.units.ML",
  L: "shopping.units.L",
  COUNT: "shopping.units.COUNT",
} as const satisfies Record<ShoppingUnit, string>;

export const failureKeys = {
  load: "shopping.failure.load",
  write: "shopping.failure.write",
  uncertain: "shopping.failure.uncertain",
} as const;
