import { useSession, sessionRevision } from "../account/useSession";
import { request } from "../api/client";
import {
  PANTRY_TTL,
  RECIPE_TTL,
  readSessionData,
} from "../account/sessionReads";
import { i18n } from "../i18n";
import type { Recipe } from "../recipes/types";
import { sortRecipesByName } from "../recipes/recipeOrder";
import { readRecipes, savePantry, saveRecipes } from "./offlineCache";

/**
 * Writes the local copy of archive and pantry in the background (#171), so both are readable
 * offline without the user opening them first. Never throws; a failed request keeps the copy.
 */

let running: Promise<void> | null = null;
/** A further call arrived while loading: the answers may be older than the change, load once more. */
let again = false;

async function loadOnce(): Promise<void> {
  const owner = useSession().accountId.value;
  const revision = sessionRevision.value;
  if (owner === null) return;
  try {
    const [recipes, pantry] = await Promise.all([
      readSessionData("recipes", RECIPE_TTL, () => request("get", "/recipes")),
      readSessionData("pantry", PANTRY_TTL, () => request("get", "/pantry")),
    ]);
    // Signed out or another account in the meantime: these answers belong to nobody here.
    if (
      useSession().accountId.value !== owner ||
      sessionRevision.value !== revision
    )
      return;
    const now = new Date();
    if (recipes.result.ok && !recipes.cached)
      saveRecipes(recipes.result.data, now);
    if (pantry.result.ok && !pantry.cached) savePantry(pantry.result.data, now);
  } catch {
    // Offline reading is a convenience; the pages load live data anyway.
  }
}

/** Loads GET /recipes and GET /pantry and stores them; concurrent calls share one run. */
export function preloadOfflineCopy(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await loadOnce();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Starts the preload without waiting for it (after login, registration, app start, saves). */
export function startOfflinePreload(): void {
  void preloadOfflineCopy();
}

/** Puts a saved recipe into the copy at once, so it is there even if the preload cannot finish. */
export function storeRecipeInCopy(recipe: Recipe): void {
  updateCopy((list) => [...list.filter((r) => r.id !== recipe.id), recipe]);
}

/** Removes a deleted recipe from the copy at once. */
export function removeRecipeFromCopy(id: number): void {
  updateCopy((list) => list.filter((r) => r.id !== id));
}

function updateCopy(change: (list: Recipe[]) => Recipe[]): void {
  const copy = readRecipes();
  if (copy !== null) {
    const list = sortRecipesByName(change(copy.data), i18n.global.locale.value);
    saveRecipes(list, new Date());
  }
}
