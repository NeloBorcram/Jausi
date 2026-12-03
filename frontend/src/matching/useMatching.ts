import type { Ref } from "vue";
import type { Failure } from "../recipes/useRecipeArchive";
import type { Recipe } from "../recipes/types";

/** A recipe together with its matching result against the pantry (US-08, US-09). */
export type MatchedRecipe = {
  recipe: Recipe;
  /** null while the pantry is unknown (not loaded), so nothing wrong is claimed. */
  missingCount: number | null;
  /** Missing ingredients in recipe order; empty while the pantry is unknown. */
  missingIngredients: { ingredientId: number; name: string }[];
};

export type ArchiveMatching = {
  /** All archive recipes with their matching, in archive order. */
  items: Ref<MatchedRecipe[]>;
  loading: Ref<boolean>;
  /** Filter flag "only fully matching recipes" (US-08). */
  fullyMatchingOnly: Ref<boolean>;
  /** items, or only the fully matching ones while the filter is on; archive order kept. */
  visible: Ref<MatchedRecipe[]>;
  /** true when the filter is on, the archive has recipes and none matches fully (US-08 AK 3). */
  noFullMatch: Ref<boolean>;
  /** true when the archive itself holds no recipe. */
  archiveEmpty: Ref<boolean>;
  /** Failure of loading the archive or the pantry; null otherwise. */
  failure: Ref<Failure | null>;
  load: () => Promise<void>;
};

export type RecipeMatching = {
  matched: Ref<MatchedRecipe | null>;
  /** true when the pantry is known and no ingredient is missing (US-09 AK 2). */
  allPresent: Ref<boolean>;
  failure: Ref<Failure | null>;
  load: () => Promise<void>;
};

/** US-08, US-09: archive combined with the pantry. */
export function useArchiveMatching(): ArchiveMatching {
  throw new Error("not implemented");
}

/** US-09: one recipe combined with the pantry. */
export function useRecipeMatching(id: number): RecipeMatching {
  void id;
  throw new Error("not implemented");
}
