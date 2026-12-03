import { ref, type Ref } from "vue";
import type { Failure } from "./useRecipeArchive";
import type { Recipe } from "./types";

export type RecipeDetail = {
  recipe: Ref<Recipe | null>;
  failure: Ref<Failure | null>;
  /** true while the delete confirmation is shown (US-19 AK 1). */
  confirmingDelete: Ref<boolean>;
  load: () => Promise<void>;
  askDelete: () => void;
  cancelDelete: () => void;
  /** Deletes after confirmation; true when the recipe is gone. */
  confirmDelete: () => Promise<boolean>;
};

/** Stub (red phase): US-05 recipe details and US-19 delete. */
export function useRecipeDetail(id: number): RecipeDetail {
  void id;
  const fail = () => {
    throw new Error("not implemented");
  };
  return {
    recipe: ref(null),
    failure: ref(null),
    confirmingDelete: ref(false),
    load: () => Promise.reject(new Error("not implemented")),
    askDelete: fail,
    cancelDelete: fail,
    confirmDelete: () => Promise.reject(new Error("not implemented")),
  };
}
