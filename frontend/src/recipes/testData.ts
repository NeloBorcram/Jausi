import type { ApiResult } from "../api/client";
import type { Recipe } from "./types";

export const TOMATENREIS: Recipe = {
  id: 7,
  name: "Tomatenreis",
  ingredients: [
    { ingredientId: 108, name: "Reis", quantity: "200 g" },
    { ingredientId: 1, name: "Tomate", quantity: null },
  ],
  instructions: "Reis kochen, Tomaten unterheben.",
  servings: null,
  preparationMinutes: null,
};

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
