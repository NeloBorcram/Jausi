import { computed, ref, watch, type Ref } from "vue";
import { request } from "../api/client";
import { readSessionData, RECIPE_TTL } from "../account/sessionReads";
import { sessionRevision, useSession } from "../account/useSession";
import {
  captureSessionScope,
  staleSessionResult,
} from "../account/sessionScope";
import {
  isUnreachable,
  readRecipes,
  saveRecipes,
} from "../offline/offlineCache";
import { loadPantry } from "../pantry/loadPantry";
import type { Failure } from "../recipes/failure";
import { failed, loadRecipe, type Loaded } from "../recipes/loadRecipe";
import { i18n } from "../i18n";
import { sortRecipesByName } from "../recipes/recipeOrder";
import { computeMatching } from "./matching";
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
  /** The current live pantry's present IDs for optional starter discovery; null if unknown. */
  pantryIds: Ref<ReadonlySet<number> | null>;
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
  load: (warm?: boolean) => Promise<void>;
};

export type RecipeMatching = {
  matched: Ref<MatchedRecipe | null>;
  /** true when the pantry is known and no ingredient is missing (US-09 AK 2). */
  allPresent: Ref<boolean>;
  failure: Ref<Failure | null>;
  /** Time of the local copy shown while offline; null when the data is live. */
  offlineSince: Ref<Date | null>;
  /** Takes the recipe from `recipe` when the caller loads it anyway; else loads it itself. */
  load: (recipe?: Promise<Loaded<Recipe>>) => Promise<void>;
};

/** Loads the present ingredients of the pantry (not the used-up ones) as a set of IDs; offline from the local copy (US-30). */
async function loadPantryIds(warm = false): Promise<Loaded<Set<number>>> {
  const loaded = await loadPantry(warm);
  if (loaded.failure) return loaded;
  const present = loaded.data.filter((item) => !item.usedUp);
  const ids = new Set(present.map((item) => item.ingredientId));
  return { data: ids, savedAt: loaded.savedAt, failure: null };
}

/** Loads the archive; offline from the local copy (US-30). */
async function loadRecipes(warm = false): Promise<Loaded<Recipe[]>> {
  const current = captureSessionScope();
  const { result, cached } = await readSessionData(
    "recipes",
    RECIPE_TTL,
    () => request("get", "/recipes"),
    warm,
  );
  if (!current() || (result.ok && useSession().state.value === "signedOut"))
    return failed(staleSessionResult);
  if (result.ok) {
    if (!cached) saveRecipes(result.data, new Date());
    return { data: result.data, savedAt: null, failure: null };
  }
  const copy = isUnreachable(result) ? readRecipes() : null;
  if (copy === null) return failed(result);
  return { data: copy.data, savedAt: copy.savedAt, failure: null };
}

/** The older time of the copies used; null when all data is live. */
function oldest(...times: (Date | null)[]): Date | null {
  return times.reduce<Date | null>(
    (min, time) => (time !== null && (min === null || time < min) ? time : min),
    null,
  );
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
  const session = useSession();
  const livePantry = ref<{
    ids: Set<number>;
    revision: number;
    accountId: string | null;
  } | null>(null);
  const pantryIds = computed<ReadonlySet<number> | null>(() =>
    session.state.value === "signedIn" &&
    livePantry.value?.revision === sessionRevision.value &&
    livePantry.value.accountId === session.accountId.value
      ? livePantry.value.ids
      : null,
  );
  let generation = 0;
  watch(
    [sessionRevision, session.accountId],
    () => {
      generation++;
      livePantry.value = null;
      items.value = [];
      loaded.value = false;
      failure.value = null;
      offlineSince.value = null;
      loading.value = false;
    },
    { flush: "sync" },
  );

  const pantryKnown = computed(() =>
    items.value.every((m) => m.missingCount !== null),
  );
  const visible = computed(() => {
    if (!fullyMatchingOnly.value || !pantryKnown.value) return items.value;
    return items.value.filter((m) => m.missingCount === 0);
  });
  const noFullMatch = computed(
    () =>
      fullyMatchingOnly.value &&
      items.value.length > 0 &&
      pantryKnown.value &&
      visible.value.length === 0,
  );
  const archiveEmpty = computed(() => loaded.value && items.value.length === 0);

  async function load(warm = false): Promise<void> {
    const current = captureSessionScope();
    const run = ++generation;
    const revision = sessionRevision.value;
    const accountId = session.accountId.value;
    livePantry.value = null;
    loading.value = true;
    try {
      const [recipes, pantry] = await Promise.all([
        loadRecipes(warm),
        loadPantryIds(warm),
      ]);
      if (!current() || run !== generation) return;
      if (recipes.failure) {
        failure.value = recipes.failure;
      } else {
        const sorted = sortRecipesByName(
          recipes.data,
          i18n.global.locale.value,
        );
        items.value = match(sorted, pantry.data);
        loaded.value = true;
        failure.value = pantry.failure;
        offlineSince.value = oldest(recipes.savedAt, pantry.savedAt);
        if (
          !pantry.failure &&
          pantry.savedAt === null &&
          recipes.savedAt === null &&
          session.state.value === "signedIn" &&
          session.accountId.value === accountId
        ) {
          livePantry.value = { ids: pantry.data, revision, accountId };
        }
      }
    } finally {
      if (run === generation) loading.value = false;
    }
  }

  return {
    items,
    loading,
    pantryIds,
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
  let generation = 0;
  watch(
    [sessionRevision, useSession().accountId],
    () => {
      generation++;
      matched.value = null;
      failure.value = null;
      offlineSince.value = null;
    },
    { flush: "sync" },
  );

  async function load(source?: Promise<Loaded<Recipe>>): Promise<void> {
    const current = captureSessionScope();
    const run = ++generation;
    const [recipe, pantry] = await Promise.all([
      source ?? loadRecipe(id),
      loadPantryIds(),
    ]);
    if (!current() || run !== generation) return;
    if (recipe.failure) {
      failure.value = recipe.failure;
      return;
    }
    matched.value = match([recipe.data], pantry.data)[0];
    failure.value = pantry.failure;
    offlineSince.value = oldest(recipe.savedAt, pantry.savedAt);
  }

  return { matched, allPresent, failure, offlineSince, load };
}
