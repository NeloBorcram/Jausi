import { ref, type Ref } from "vue";
import { request, type ApiError } from "../api/client";
import type { components } from "../api/schema";

/**
 * Ingredient suggestions while typing (US-13), shared by pantry and recipe forms.
 * Only catalog ingredients can be chosen; nothing is ever created.
 */
export type Ingredient = components["schemas"]["Ingredient"];

/** Failed request, translated with errorText() from ../i18n. */
export type SuggestionFailure =
  { kind: "offline" } | { kind: "error"; error: ApiError };

/** Pause after the last keystroke before a search is sent. */
const DEBOUNCE_MS = 150;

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
  /** Index of the highlighted suggestion; 0 once suggestions arrive, -1 when there are none. */
  active: Ref<number>;
  /** Arrow keys: moves the highlight by step, wrapping around. */
  move: (step: number) => void;
  /** Drops a pending (debounced) search; call on unmount. */
  cancel: () => void;
};

export function useIngredientSuggestions(
  options: IngredientSuggestionsOptions,
): IngredientSuggestions {
  const query = ref("");
  const suggestions = ref<Ingredient[]>([]);
  const notInCatalog = ref(false);
  const failure = ref<SuggestionFailure | null>(null);
  // Only the answer to the latest search counts; older ones arrive too late.
  let latestSearch = 0;
  let pending: {
    timer: ReturnType<typeof setTimeout>;
    done: () => void;
  } | null = null;

  function show(found: Ingredient[], missing: boolean): void {
    suggestions.value = found;
    notInCatalog.value = missing;
  }

  function cancelPending(): void {
    if (pending) {
      clearTimeout(pending.timer);
      pending.done();
      pending = null;
    }
  }

  async function search(text: string, current: number): Promise<void> {
    const result = await request("get", "/ingredients", {
      query: { search: text },
    });
    if (current !== latestSearch) return;
    if (result.ok) {
      show(result.data, result.data.length === 0);
    } else {
      show([], false);
      failure.value =
        result.kind === "offline"
          ? { kind: "offline" }
          : { kind: "error", error: result.error };
    }
  }

  function update(text: string): Promise<void> {
    query.value = text;
    const trimmed = text.trim();
    const current = ++latestSearch;
    failure.value = null;
    cancelPending();
    if (!trimmed) {
      show([], false);
      return Promise.resolve();
    }
    // Only the last text after a pause of DEBOUNCE_MS is searched.
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        pending = null;
        void search(trimmed, current).then(resolve);
      }, DEBOUNCE_MS);
      pending = { timer, done: resolve };
    });
  }

  function select(ingredient: Ingredient): void {
    latestSearch++;
    cancelPending();
    query.value = ingredient.name;
    failure.value = null;
    show([], false);
    options.onSelect(ingredient);
  }

  function confirm(): void {
    const name = query.value.trim().toLocaleLowerCase();
    const match = suggestions.value.find(
      (ingredient) => ingredient.name.toLocaleLowerCase() === name,
    );
    if (match) select(match);
  }

  // Red-phase stubs: not implemented yet.
  const active = ref(-1);
  function move(_step: number): void {}

  return {
    active,
    move,
    query,
    suggestions,
    notInCatalog,
    failure,
    update,
    select,
    confirm,
    cancel: cancelPending,
  };
}
