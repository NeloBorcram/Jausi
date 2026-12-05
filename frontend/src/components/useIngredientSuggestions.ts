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
  /** Enter key: takes over the highlighted suggestion, if any. */
  confirm: () => void;
  /** Index of the highlighted suggestion; the exact name match or 0 once suggestions arrive, -1 when there are none. */
  active: Ref<number>;
  /** Arrow keys: moves the highlight by step, wrapping around; down reopens a closed list. */
  move: (step: number) => void;
  /** Drops a pending (debounced) search; call on unmount. */
  cancel: () => void;
  /** Escape key: closes the suggestion list and removes the highlight. */
  close: () => void;
};

export function useIngredientSuggestions(
  options: IngredientSuggestionsOptions,
): IngredientSuggestions {
  const query = ref("");
  const suggestions = ref<Ingredient[]>([]);
  const notInCatalog = ref(false);
  const failure = ref<SuggestionFailure | null>(null);
  const active = ref(-1);
  // Only the answer to the latest search counts; older ones arrive too late.
  let latestSearch = 0;
  // true after Escape, until the text changes.
  let closed = false;
  /** The text of the last answered search. */
  let answered = "";
  let pending: {
    timer: ReturnType<typeof setTimeout>;
    done: () => void;
  } | null = null;

  function show(found: Ingredient[], missing: boolean, text = ""): void {
    suggestions.value = found;
    // The first suggestion is pre-selected, unless one is named exactly like the text.
    const exact = suggestions.value.findIndex(
      (ingredient) =>
        ingredient.name.toLocaleLowerCase() === text.toLocaleLowerCase(),
    );
    active.value = suggestions.value.length > 0 ? Math.max(exact, 0) : -1;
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
    if (closed) {
      // The list stays closed; only whether the text is in the catalog counts.
      if (result.ok) {
        answered = text;
        show([], result.data.length === 0);
      }
      return;
    }
    if (result.ok) {
      answered = text;
      show(result.data, result.data.length === 0, text);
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
    closed = false;
    // The shown list belongs to the old text: nothing is highlighted until the new list arrives.
    active.value = -1;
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
    closed = false;
    // Empty again, so the next ingredient can be typed right away.
    query.value = "";
    failure.value = null;
    show([], false);
    options.onSelect(ingredient);
  }

  function confirm(): void {
    const highlighted = suggestions.value[active.value];
    if (highlighted) return select(highlighted);
    // Outdated list: only a suggestion named exactly like the text counts.
    const name = query.value.trim().toLocaleLowerCase();
    const exact = suggestions.value.find(
      (ingredient) => ingredient.name.toLocaleLowerCase() === name,
    );
    if (exact) select(exact);
  }

  function close(): void {
    closed = true;
    // Closing the list does not make unknown text a known ingredient; a search still on its
    // way goes on, so saving can tell.
    show([], notInCatalog.value && answered === query.value.trim());
  }

  function move(step: number): void {
    if (closed && step > 0) {
      void update(query.value);
      return;
    }
    const count = suggestions.value.length;
    if (count === 0) return;
    active.value = (active.value + step + count) % count;
  }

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
    close,
  };
}
