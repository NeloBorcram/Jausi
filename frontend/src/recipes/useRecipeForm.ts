import { ref, type ComputedRef, type Ref } from "vue";
import { request, type FieldError } from "../api/client";
import { fieldErrorText } from "../i18n";
import type { Ingredient } from "../components/useIngredientSuggestions";
import { toFailure, type Failure } from "./useRecipeArchive";
import type { Recipe, RecipeInput } from "./types";

/** Most ingredients one recipe may have (api/openapi.yaml, maxItems). */
export const MAX_INGREDIENTS = 50;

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
  /** Name of the ingredient that was added twice, for the hint text. */
  duplicateName: Ref<string>;
  /** true after adding an ingredient was refused because the recipe has MAX_INGREDIENTS already. */
  limitHint: Ref<boolean>;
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
  /** true while the form differs from its last loaded or saved state. */
  dirty: ComputedRef<boolean>;
  /** Field to focus after a failed save: first of name, ingredients, instructions with an error. */
  firstErrorField: ComputedRef<string | undefined>;
};

/** US-04 create and US-06 edit. Without an id the form creates. */
export function useRecipeForm(id?: number): RecipeForm {
  const name = ref("");
  const instructions = ref("");
  const lines = ref<FormLine[]>([]);
  const duplicateHint = ref(false);
  const duplicateName = ref("");
  const limitHint = ref(false);
  const fieldErrors = ref<FieldError[]>([]);
  const failure = ref<Failure | null>(null);
  const saving = ref(false);

  async function load(): Promise<void> {
    if (id === undefined) return;
    const result = await request("get", "/recipes/{id}", { params: { id } });
    if (!result.ok) {
      failure.value = toFailure(result);
      return;
    }
    failure.value = null;
    name.value = result.data.name;
    instructions.value = result.data.instructions;
    lines.value = result.data.ingredients.map((line) => ({
      ingredientId: line.ingredientId,
      name: line.name,
      quantity: line.quantity ?? "",
    }));
  }

  function addIngredient(ingredient: Ingredient): void {
    if (lines.value.some((line) => line.ingredientId === ingredient.id)) {
      duplicateHint.value = true;
      duplicateName.value = ingredient.name;
      return;
    }
    duplicateHint.value = false;
    if (lines.value.length >= MAX_INGREDIENTS) {
      limitHint.value = true;
      return;
    }
    limitHint.value = false;
    lines.value.push({
      ingredientId: ingredient.id,
      name: ingredient.name,
      quantity: "",
    });
  }

  function removeIngredient(ingredientId: number): void {
    limitHint.value = false;
    lines.value = lines.value.filter(
      (line) => line.ingredientId !== ingredientId,
    );
  }

  function setQuantity(ingredientId: number, quantity: string): void {
    const line = lines.value.find((l) => l.ingredientId === ingredientId);
    if (line) line.quantity = quantity;
  }

  function errorFor(field: string): string | undefined {
    const error = fieldErrors.value.find((e) => e.field === field);
    return error ? fieldErrorText(error) : undefined;
  }

  function body(): RecipeInput {
    return {
      name: name.value,
      ingredients: lines.value.map((line) =>
        line.quantity.trim() === ""
          ? { ingredientId: line.ingredientId }
          : { ingredientId: line.ingredientId, quantity: line.quantity },
      ),
      instructions: instructions.value,
    };
  }

  async function save(): Promise<Recipe | null> {
    saving.value = true;
    fieldErrors.value = [];
    failure.value = null;
    const result =
      id === undefined
        ? await request("post", "/recipes", { body: body() })
        : await request("put", "/recipes/{id}", {
            params: { id },
            body: body(),
          });
    saving.value = false;
    if (result.ok) return result.data;
    if (result.kind === "error" && result.error.fields.length > 0) {
      fieldErrors.value = result.error.fields;
      return null;
    }
    failure.value = toFailure(result);
    return null;
  }

  // Red-phase stubs: not implemented yet.
  const dirty = { value: false } as ComputedRef<boolean>;
  const firstErrorField = { value: undefined } as ComputedRef<
    string | undefined
  >;

  return {
    dirty,
    firstErrorField,
    name,
    instructions,
    lines,
    duplicateHint,
    duplicateName,
    limitHint,
    fieldErrors,
    failure,
    saving,
    load,
    addIngredient,
    removeIngredient,
    setQuantity,
    errorFor,
    save,
  };
}
