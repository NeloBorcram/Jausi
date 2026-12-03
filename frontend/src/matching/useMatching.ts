import { computed, ref, type Ref } from "vue";
import { request } from "../api/client";
import { toFailure, type Failure } from "../recipes/useRecipeArchive";
import { computeMatching, filterFullyMatching } from "./matching";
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
  /** Time of the local copy shown while offline; null when the data is live. */
  offlineSince: Ref<Date | null>;
  load: () => Promise<void>;
};

export type RecipeMatching = {
  matched: Ref<MatchedRecipe | null>;
  /** true when the pantry is known and no ingredient is missing (US-09 AK 2). */
  allPresent: Ref<boolean>;
  failure: Ref<Failure | null>;
  /** Time of the local copy shown while offline; null when the data is live. */
  offlineSince: Ref<Date | null>;
  load: () => Promise<void>;
};

/** Loads the pantry as a set of ingredient IDs; null plus a failure when unavailable. */
async function loadPantry(): Promise<
  { ids: Set<number>; failure: null } | { ids: null; failure: Failure }
> {
  const result = await request("get", "/pantry");
  if (!result.ok) return { ids: null, failure: toFailure(result) };
  return {
    ids: new Set(result.data.map((item) => item.ingredientId)),
    failure: null,
  };
}

/** Combines recipes with the pantry; without a known pantry nothing is claimed. */
function match(recipes: Recipe[], pantry: Set<number> | null): MatchedRecipe[] {
  if (pantry === null) {
    return recipes.map((recipe) => ({
      recipe,
      missingCount: null,
      missingIngredients: [],
    }));
  }
  const results = computeMatching(
    recipes.map((recipe) => ({
      recipeId: recipe.id,
      name: recipe.name,
      ingredientIds: recipe.ingredients.map((line) => line.ingredientId),
    })),
    pantry,
  );
  return recipes.map((recipe, index) => {
    const missing = new Set(results[index].missingIngredientIds);
    return {
      recipe,
      missingCount: results[index].missingCount,
      missingIngredients: recipe.ingredients
        .filter((line) => missing.delete(line.ingredientId))
        .map((line) => ({ ingredientId: line.ingredientId, name: line.name })),
    };
  });
}

/** US-08, US-09: archive combined with the pantry. */
export function useArchiveMatching(): ArchiveMatching {
  const items = ref<MatchedRecipe[]>([]);
  const loading = ref(true);
  const loaded = ref(false);
  const fullyMatchingOnly = ref(false);
  const failure = ref<Failure | null>(null);
  const offlineSince = ref<Date | null>(null);

  const pantryKnown = computed(() =>
    items.value.every((m) => m.missingCount !== null),
  );
  const visible = computed(() => {
    if (!fullyMatchingOnly.value || !pantryKnown.value) return items.value;
    const fully = new Set(
      filterFullyMatching(
        items.value.map((m) => ({
          recipeId: m.recipe.id,
          name: m.recipe.name,
          missingCount: m.missingCount ?? 0,
          missingIngredientIds: [],
        })),
      ).map((r) => r.recipeId),
    );
    return items.value.filter((m) => fully.has(m.recipe.id));
  });
  const noFullMatch = computed(
    () =>
      fullyMatchingOnly.value &&
      items.value.length > 0 &&
      pantryKnown.value &&
      visible.value.length === 0,
  );
  const archiveEmpty = computed(() => loaded.value && items.value.length === 0);

  async function load(): Promise<void> {
    loading.value = true;
    const [recipes, pantry] = await Promise.all([
      request("get", "/recipes"),
      loadPantry(),
    ]);
    if (!recipes.ok) {
      failure.value = toFailure(recipes);
    } else {
      items.value = match(recipes.data, pantry.ids);
      loaded.value = true;
      failure.value = pantry.failure;
    }
    loading.value = false;
  }

  return {
    items,
    loading,
    fullyMatchingOnly,
    visible,
    noFullMatch,
    archiveEmpty,
    failure,
    offlineSince,
    load,
  };
}

/** US-09: one recipe combined with the pantry. */
export function useRecipeMatching(id: number): RecipeMatching {
  const matched = ref<MatchedRecipe | null>(null);
  const failure = ref<Failure | null>(null);
  const offlineSince = ref<Date | null>(null);
  const allPresent = computed(() => matched.value?.missingCount === 0);

  async function load(): Promise<void> {
    const [recipe, pantry] = await Promise.all([
      request("get", "/recipes/{id}", { params: { id } }),
      loadPantry(),
    ]);
    if (!recipe.ok) {
      failure.value = toFailure(recipe);
      return;
    }
    matched.value = match([recipe.data], pantry.ids)[0];
    failure.value = pantry.failure;
  }

  return { matched, allPresent, failure, offlineSince, load };
}
