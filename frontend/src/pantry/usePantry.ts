import { ref, type Ref } from "vue";
import type { ApiError } from "../api/client";
import type { components } from "../api/schema";

/** Pantry page logic (US-01 to US-03). Stub: red phase, nothing implemented. */
export type PantryItem = components["schemas"]["PantryItem"];

/** Failed request, translated with errorText() from ../i18n. */
export type PantryFailure =
  { kind: "offline" } | { kind: "error"; error: ApiError };

export type Pantry = {
  /** Items in the order shown: alphabetical by name, as GET /pantry returns them. */
  items: Ref<PantryItem[]>;
  /** true once the list has been loaded successfully at least once. */
  loaded: Ref<boolean>;
  /** true when the list is loaded and has no items (shows the empty-state hint). */
  isEmpty: Ref<boolean>;
  /** Set when the last request failed; null otherwise. */
  failure: Ref<PantryFailure | null>;
  load: () => Promise<void>;
  /** PUT /pantry/{ingredientId}; idempotent. */
  add: (ingredient: { id: number; name: string }) => Promise<void>;
  /** DELETE /pantry/{ingredientId} without confirmation. */
  remove: (ingredientId: number) => Promise<void>;
};

export function usePantry(): Pantry {
  const items = ref<PantryItem[]>([]);
  const loaded = ref(false);
  const isEmpty = ref(false);
  const failure = ref<PantryFailure | null>(null);
  const unsupported = (): Promise<void> =>
    Promise.reject(new Error("not implemented"));
  return {
    items,
    loaded,
    isEmpty,
    failure,
    load: unsupported,
    add: unsupported,
    remove: unsupported,
  };
}
