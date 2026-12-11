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
  /** Index of the active suggestion; -1 after typing until an arrow key or hover activates one. */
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
  /** true while the shown list answers the current text. */
  let upToDate = false;
  /** true when ArrowDown reopened the list: its first suggestion becomes active. */
  let activateFirst = false;
  let pending: {
    timer: ReturnType<typeof setTimeout>;
    done: () => void;
  } | null = null;

  function show(found: Ingredient[], missing: boolean): void {
    suggestions.value = found;
    // Nothing is active after typing (combobox pattern); only reopening with ArrowDown activates the first.
    active.value = activateFirst && found.length > 0 ? 0 : -1;
    activateFirst = false;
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
      show(result.data, result.data.length === 0);
      upToDate = true;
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
    upToDate = false;
    // The shown list belongs to the old text: nothing is highlighted until the new list arrives.
    active.value = -1;
    const trimmed = text.trim();
    const current = ++latestSearch;
    failure.value = null;
    cancelPending();
    if (!trimmed) {
      activateFirst = false;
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
    upToDate = false;
    activateFirst = false;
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
    if (exact) return select(exact);
    // Current list without an exact match: the first suggestion.
    const first = suggestions.value[0];
    if (upToDate && first) select(first);
  }

  function close(): void {
    closed = true;
    upToDate = false;
    activateFirst = false;
    // Closing the list does not make unknown text a known ingredient; a search still on its
    // way goes on, so saving can tell.
    show([], notInCatalog.value && answered === query.value.trim());
  }

  function move(step: number): void {
    if (closed && step > 0) {
      void update(query.value);
      activateFirst = true;
      return;
    }
    const count = suggestions.value.length;
    if (count === 0) return;
    // From no active suggestion, down starts at the first and up at the last.
    const from = active.value === -1 ? (step > 0 ? -1 : count) : active.value;
    active.value = (((from + step) % count) + count) % count;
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
