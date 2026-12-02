import type { Ref } from "vue";
import type { ApiError } from "../api/client";
import type { components } from "../api/schema";

/**
 * Ingredient suggestions while typing (US-13), shared by pantry and recipe forms.
 * Only catalog ingredients can be chosen; nothing is ever created.
 */
export type Ingredient = components["schemas"]["Ingredient"];

/** Failed request, translated with errorText() from ../i18n. */
export type SuggestionFailure =
  { kind: "offline" } | { kind: "error"; error: ApiError };

export type IngredientSuggestionsOptions = {
  /** Called with the chosen catalog ingredient. */
  onSelect: (ingredient: Ingredient) => void;
};

export type IngredientSuggestions = {
  /** Text in the input field. */
  query: Ref<string>;
  /** Suggestions from GET /ingredients in the order the API returns them. */
  suggestions: Ref<Ingredient[]>;
  /** true when the search text matches no catalog ingredient (AK 4). */
  notInCatalog: Ref<boolean>;
  /** Set when the last search failed; null otherwise. */
  failure: Ref<SuggestionFailure | null>;
  /** Sets the input text and loads matching suggestions. */
  update: (text: string) => Promise<void>;
  /** Takes over a suggestion. */
  select: (ingredient: Ingredient) => void;
  /** Enter key: takes over the suggestion whose name equals the input, if any. */
  confirm: () => void;
};

export function useIngredientSuggestions(
  options: IngredientSuggestionsOptions,
): IngredientSuggestions {
  void options;
  throw new Error("not implemented");
}
