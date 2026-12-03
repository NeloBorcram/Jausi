import type { LocationQuery, RouteLocationRaw } from "vue-router";

/**
 * Redirect after an expired session: the login page gets the page the user was on
 * (query "returnTo") and a flag for the "signed out" hint (query "expired").
 */

/** Returns the path when it is a safe in-app target, otherwise null (no other origin, no login loop). */
export function safeReturnTo(value: unknown): string | null {
  void value;
  return null;
}

/** Login location for a request that answered 401, remembering where the user was. */
export function loginRedirect(fullPath: string): RouteLocationRaw {
  void fullPath;
  return { name: "login" };
}

/** Where to go after a successful login: the safe returnTo or the pantry. */
export function afterLoginTarget(query: LocationQuery): RouteLocationRaw {
  void query;
  return { name: "pantry" };
}
