import { ref, type Ref } from "vue";
import { request } from "../api/client";
import { removeRecipeFromCopy } from "../offline/offlinePreload";
import { toFailure, type Failure } from "./failure";
import { loadRecipe, type Loaded } from "./loadRecipe";
import type { Recipe } from "./types";

export type RecipeDetail = {
  recipe: Ref<Recipe | null>;
  failure: Ref<Failure | null>;
  /** Time of the local copy shown while offline; null when the data is live. */
  offlineSince: Ref<Date | null>;
  /** true while the delete confirmation is shown (US-19 AK 1). */
  confirmingDelete: Ref<boolean>;
  /** A deletion failed without a connection; stays until the next attempt. */
  deleteUnsent: Ref<boolean>;
  /** Loads the recipe; resolves with the result so others can reuse it without a second request. */
  load: () => Promise<Loaded<Recipe>>;
  askDelete: () => void;
  cancelDelete: () => void;
  /** Deletes after confirmation; true when the recipe is gone. */
  confirmDelete: () => Promise<boolean>;
};

/** US-05 recipe details and US-19 delete. */
export function useRecipeDetail(id: number): RecipeDetail {
  const recipe = ref<Recipe | null>(null);
  const failure = ref<Failure | null>(null);
  const offlineSince = ref<Date | null>(null);
  const confirmingDelete = ref(false);

  const deleteUnsent = ref(false);

  async function load(): Promise<Loaded<Recipe>> {
    const loaded = await loadRecipe(id);
    if (loaded.failure) {
      failure.value = loaded.failure;
    } else {
      recipe.value = loaded.data;
      failure.value = null;
      offlineSince.value = loaded.savedAt;
    }
    return loaded;
  }

  function askDelete(): void {
    deleteUnsent.value = false;
    confirmingDelete.value = true;
  }

  function cancelDelete(): void {
    confirmingDelete.value = false;
  }

  async function confirmDelete(): Promise<boolean> {
    if (!confirmingDelete.value) return false;
    deleteUnsent.value = false;
    const result = await request("delete", "/recipes/{id}", { params: { id } });
    confirmingDelete.value = false;
    if (result.ok) {
      failure.value = null;
      // The archive page may go offline before it reloads; the copy must not keep the recipe (#171).
      removeRecipeFromCopy(id);
      return true;
    }
    failure.value = toFailure(result);
    deleteUnsent.value = result.kind === "offline";
    return false;
  }

  return {
    recipe,
    failure,
    offlineSince,
    confirmingDelete,
    deleteUnsent,
    load,
    askDelete,
    cancelDelete,
    confirmDelete,
  };
}
