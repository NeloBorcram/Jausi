import { ref, type Ref } from "vue";
import { request } from "../api/client";
import { toFailure, type Failure } from "./useRecipeArchive";
import type { Recipe } from "./types";

export type RecipeDetail = {
  recipe: Ref<Recipe | null>;
  failure: Ref<Failure | null>;
  /** Time of the local copy shown while offline; null when the data is live. */
  offlineSince: Ref<Date | null>;
  /** true while the delete confirmation is shown (US-19 AK 1). */
  confirmingDelete: Ref<boolean>;
  load: () => Promise<void>;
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

  async function load(): Promise<void> {
    const result = await request("get", "/recipes/{id}", { params: { id } });
    if (result.ok) {
      recipe.value = result.data;
      failure.value = null;
    } else {
      failure.value = toFailure(result);
    }
  }

  function askDelete(): void {
    confirmingDelete.value = true;
  }

  function cancelDelete(): void {
    confirmingDelete.value = false;
  }

  async function confirmDelete(): Promise<boolean> {
    if (!confirmingDelete.value) return false;
    const result = await request("delete", "/recipes/{id}", { params: { id } });
    confirmingDelete.value = false;
    if (result.ok) {
      failure.value = null;
      return true;
    }
    failure.value = toFailure(result);
    return false;
  }

  return {
    recipe,
    failure,
    offlineSince,
    confirmingDelete,
    load,
    askDelete,
    cancelDelete,
    confirmDelete,
  };
}
