import recipeExample from "../../../data/test/recipe-api-example.json";
import type { ApiResult } from "../api/client";
import type { Recipe } from "./types";

// Shared synthetic input/response example checked against the real HTTP API in RecipeCreateTest.
export const TOMATENREIS: Recipe = recipeExample.response;

export const EIERREIS: Recipe = {
  id: 8,
  name: "Eierreis",
  ingredients: [{ ingredientId: 108, name: "Reis", quantity: null }],
  instructions: "Braten.",
  servings: null,
  preparationMinutes: null,
};

export function ok<T>(data: T): ApiResult<T> {
  return { ok: true, data };
}

export function apiError(
  status: number,
  code: string,
  fields: { field: string; reason: string }[] = [],
): ApiResult<never> {
  return {
    ok: false,
    kind: "error",
    status,
    error: { code, fields } as never,
  };
}
