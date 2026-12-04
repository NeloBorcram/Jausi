import { computed, ref, type Ref } from "vue";
import { request, type ApiError, type ApiResult } from "../api/client";
import {
  isUnreachable,
  readRecipes,
  saveRecipes,
} from "../offline/offlineCache";
import type { Recipe } from "./types";

/** Failed request, translated with errorText() from ../i18n. */
export type Failure = { kind: "offline" } | { kind: "error"; error: ApiError };

/** Converts a failed request into a Failure; a proxy error counts as no connection. */
export function toFailure(
  result: Extract<ApiResult<unknown>, { ok: false }>,
): Failure {
  return result.kind === "offline" || isUnreachable(result)
    ? { kind: "offline" }
    : { kind: "error", error: result.error };
}

export type RecipeArchive = {
  /** Recipes in the order of GET /recipes (alphabetical). */
  recipes: Ref<Recipe[]>;
  /** true until the first load has finished. */
  loading: Ref<boolean>;
  /** true when the archive was loaded and holds no recipe (US-05 AK 3). */
  isEmpty: Ref<boolean>;
  failure: Ref<Failure | null>;
  /** Time of the local copy shown while offline; null when the data is live. */
  offlineSince: Ref<Date | null>;
  load: () => Promise<void>;
};

/** US-05: archive loading. */
export function useRecipeArchive(): RecipeArchive {
  const recipes = ref<Recipe[]>([]);
  const loading = ref(true);
  const loaded = ref(false);
  const failure = ref<Failure | null>(null);
  const offlineSince = ref<Date | null>(null);
  const isEmpty = computed(() => loaded.value && recipes.value.length === 0);

  async function load(): Promise<void> {
    loading.value = true;
    const result = await request("get", "/recipes");
    // Unreachable server: show the copy of the last connection, read-only (US-30).
    const copy = isUnreachable(result) ? readRecipes() : null;
    if (result.ok) {
      recipes.value = result.data;
      loaded.value = true;
      failure.value = null;
      offlineSince.value = null;
      saveRecipes(result.data, new Date());
    } else if (copy) {
      recipes.value = copy.data;
      loaded.value = true;
      failure.value = null;
      offlineSince.value = copy.savedAt;
    } else {
      failure.value = toFailure(result);
    }
    loading.value = false;
  }

  return { recipes, loading, isEmpty, failure, offlineSince, load };
}
