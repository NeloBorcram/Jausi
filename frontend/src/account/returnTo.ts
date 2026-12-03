import type { LocationQuery, RouteLocationRaw } from "vue-router";

/**
 * Redirect after an expired session: the login page gets the page the user was on
 * (query "returnTo") and a flag for the "signed out" hint (query "expired").
 */

/** Returns the path when it is a safe in-app target, otherwise null (no other origin, no login loop). */
export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // Only same-origin paths: "//host" and "/\host" would leave the app, backslashes never belong.
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return null;
  }
  const base = "http://jausi.invalid";
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    return null;
  }
  if (url.origin !== base) return null;
  // Returning to the login or register page would only loop.
  // Paths match case-insensitively in the router, so compare in lower case.
  const path = url.pathname.toLowerCase().replace(/\/+$/, "");
  if (LOOP_PATHS.has(path)) return null;
  return value;
}

const LOOP_PATHS = new Set(["/login", "/register"]);

/** Login location for a request that answered 401, remembering where the user was. */
export function loginRedirect(fullPath: string): RouteLocationRaw {
  const returnTo = safeReturnTo(fullPath);
  return {
    name: "login",
    query: returnTo === null ? { expired: "1" } : { returnTo, expired: "1" },
  };
}

/** Where to go after a successful login: the safe returnTo or the pantry. */
export function afterLoginTarget(query: LocationQuery): RouteLocationRaw {
  return safeReturnTo(query.returnTo) ?? { name: "pantry" };
}
