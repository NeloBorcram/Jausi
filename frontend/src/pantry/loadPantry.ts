import { request } from "../api/client";
import { PANTRY_TTL, readSessionData } from "../account/sessionReads";
import {
  captureSessionScope,
  staleSessionResult,
} from "../account/sessionScope";
import { useSession } from "../account/useSession";
import { isUnreachable, readPantry, savePantry } from "../offline/offlineCache";
import { failed, type Loaded } from "../recipes/loadRecipe";
import type { PantryItem } from "./usePantry";

/**
 * Loads GET /pantry and keeps the answer as the local copy; without a connection the copy of the
 * last one is used instead (US-30).
 */
export async function loadPantry(warm = false): Promise<Loaded<PantryItem[]>> {
  const current = captureSessionScope();
  const { result, cached } = await readSessionData(
    "pantry",
    PANTRY_TTL,
    () => request("get", "/pantry"),
    warm,
  );
  if (!current() || (result.ok && useSession().state.value === "signedOut"))
    return failed(staleSessionResult);
  if (result.ok) {
    if (!cached) savePantry(result.data, new Date());
    return { data: result.data, savedAt: null, failure: null };
  }
  const copy = isUnreachable(result) ? readPantry() : null;
  if (copy === null) return failed(result);
  return { data: copy.data, savedAt: copy.savedAt, failure: null };
}
