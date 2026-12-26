import { request } from "../api/client";
import {
  captureSessionScope,
  staleSessionResult,
} from "../account/sessionScope";
import { useSession } from "../account/useSession";
import { isUnreachable, readRecipes } from "../offline/offlineCache";
import { toFailure, type Failure } from "./failure";
import type { Recipe } from "./types";

/** Loaded data; savedAt is the time of the local copy used while offline, null when live. */
export type Loaded<T> =
  | { data: T; savedAt: Date | null; failure: null }
  | { data: null; savedAt: null; failure: Failure };

export function failed(result: Parameters<typeof toFailure>[0]): Loaded<never> {
  return { data: null, savedAt: null, failure: toFailure(result) };
}

/** Loads one recipe; offline from the stored archive (US-30). */
export async function loadRecipe(id: number): Promise<Loaded<Recipe>> {
  const current = captureSessionScope();
  const result = await request("get", "/recipes/{id}", { params: { id } });
  if (!current() || (result.ok && useSession().state.value === "signedOut"))
    return failed(staleSessionResult);
  if (result.ok) return { data: result.data, savedAt: null, failure: null };
  const copy = isUnreachable(result) ? readRecipes() : null;
  const stored = copy?.data.find((recipe) => recipe.id === id);
  if (!copy || !stored) return failed(result);
  return { data: stored, savedAt: copy.savedAt, failure: null };
}
