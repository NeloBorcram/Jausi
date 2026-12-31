import { catalogReads, personalReads } from "../api/readCache";
import type { ApiResult } from "../api/client";
import { i18n } from "../i18n";
import { writesBlocked } from "../offline/offlineStatus";
import { captureSessionScope, staleSessionResult } from "./sessionScope";
import { sessionRevision, useSession, validAccountId } from "./useSession";

export const PANTRY_TTL = 30_000;
export const RECIPE_TTL = 60_000;
export const FAVORITES_TTL = 60_000;
export const CATALOG_TTL = 24 * 60 * 60 * 1000;

type Read<T> = { result: ApiResult<T>; cached: boolean };

/** Only confirmed account-scoped, language-specific reads; callers opt in for navigation. */
export async function readSessionData<T>(
  resource: string,
  ttl: number,
  load: () => Promise<ApiResult<T>>,
  warm = false,
  catalog = false,
): Promise<Read<T>> {
  const session = useSession();
  const current = captureSessionScope();
  if (
    session.state.value !== "signedIn" ||
    !validAccountId(session.accountId.value) ||
    writesBlocked.value
  ) {
    return { result: await load(), cached: false };
  }
  const key = JSON.stringify([
    session.accountId.value,
    sessionRevision.value,
    i18n.global.locale.value,
    resource,
  ]);
  const cache = catalog ? catalogReads : personalReads;
  const cached = warm ? cache.peek<T>(key) : null;
  if (cached) return { result: cached, cached: true };
  const result = await cache.read(key, ttl, load, !warm);
  return { result: current() ? result : staleSessionResult, cached: false };
}
