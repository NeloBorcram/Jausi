import type { PantryItem } from "../pantry/usePantry";
import type { Recipe } from "../recipes/types";

/**
 * Local copy of the last successful GET /recipes and GET /pantry (US-30, ADR-0005).
 * One copy per device; it is removed when the user signs out or the session expires.
 */

/** The part of the Web Storage API the cache uses; tests inject an in-memory one. */
export type OfflineStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

/** Stored data with the time of the successful load it comes from. */
export type CachedCopy<T> = { data: T; savedAt: Date };

/** Replaces the storage (tests); null means "no storage available". */
export function setOfflineStorage(_storage: OfflineStorage | null): void {}

/** For tests: back to the default storage (globalThis.localStorage when available). */
export function resetOfflineStorage(): void {}

export function saveRecipes(_data: Recipe[], _now: Date): void {}

export function savePantry(_data: PantryItem[], _now: Date): void {}

/** The stored archive, or null when there is none, it is unreadable or storage fails. */
export function readRecipes(): CachedCopy<Recipe[]> | null {
  return null;
}

/** The stored pantry, or null when there is none, it is unreadable or storage fails. */
export function readPantry(): CachedCopy<PantryItem[]> | null {
  return null;
}

/** Removes the whole local copy; never throws. */
export function clear(): void {}

/** Clears the copy whenever the user is signed out (logout, deleted account, expired session). */
export function registerOfflineCleanup(): void {}
