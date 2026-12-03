import { ref, type Ref } from "vue";
import type { ApiError } from "../api/client";
import type { Recipe } from "./types";

/** Failed request, translated with errorText() from ../i18n. */
export type Failure = { kind: "offline" } | { kind: "error"; error: ApiError };

export type RecipeArchive = {
  /** Recipes in the order of GET /recipes (alphabetical). */
  recipes: Ref<Recipe[]>;
  /** true until the first load has finished. */
  loading: Ref<boolean>;
  /** true when the archive was loaded and holds no recipe (US-05 AK 3). */
  isEmpty: Ref<boolean>;
  failure: Ref<Failure | null>;
  load: () => Promise<void>;
};

/** Stub (red phase): US-05 archive loading. */
export function useRecipeArchive(): RecipeArchive {
  return {
    recipes: ref([]),
    loading: ref(true),
    isEmpty: ref(false),
    failure: ref(null),
    load: () => Promise.reject(new Error("not implemented")),
  };
}
