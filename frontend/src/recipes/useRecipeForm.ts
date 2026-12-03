import { ref, type Ref } from "vue";
import type { FieldError } from "../api/client";
import type { Ingredient } from "../components/useIngredientSuggestions";
import type { Failure } from "./useRecipeArchive";
import type { Recipe } from "./types";

export type FormLine = {
  ingredientId: number;
  name: string;
  /** Free text, may be empty. */
  quantity: string;
};

export type RecipeForm = {
  name: Ref<string>;
  instructions: Ref<string>;
  lines: Ref<FormLine[]>;
  /** true after the same ingredient was added again (US-04 AK 4). */
  duplicateHint: Ref<boolean>;
  /** Field errors of the last failed save, as sent by the API. */
  fieldErrors: Ref<FieldError[]>;
  failure: Ref<Failure | null>;
  saving: Ref<boolean>;
  /** Edit mode: fills the form from GET /recipes/{id}. */
  load: () => Promise<void>;
  addIngredient: (ingredient: Ingredient) => void;
  removeIngredient: (ingredientId: number) => void;
  setQuantity: (ingredientId: number, quantity: string) => void;
  /** Translated error text for one field, or undefined. */
  errorFor: (field: string) => string | undefined;
  /** POST (create) or PUT (edit); the saved recipe, or null when not saved. */
  save: () => Promise<Recipe | null>;
};

/** Stub (red phase): US-04 create and US-06 edit. Without an id the form creates. */
export function useRecipeForm(id?: number): RecipeForm {
  void id;
  const fail = () => {
    throw new Error("not implemented");
  };
  return {
    name: ref(""),
    instructions: ref(""),
    lines: ref([]),
    duplicateHint: ref(false),
    fieldErrors: ref([]),
    failure: ref(null),
    saving: ref(false),
    load: () => Promise.reject(new Error("not implemented")),
    addIngredient: fail,
    removeIngredient: fail,
    setQuantity: fail,
    errorFor: fail,
    save: () => Promise.reject(new Error("not implemented")),
  };
}
