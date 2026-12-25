import {
  type Avatar,
  clearSession,
  onLocalSignOut,
  onSignOut,
  setKnownEmailStore,
  setPendingLogoutStore,
  useSession,
  validAccountId,
} from "../account/useSession";
import { ref } from "vue";
import { UNREACHABLE_STATUS, type ApiResult } from "../api/client";
import type { PantryItem } from "../pantry/usePantry";
import type { Recipe } from "../recipes/types";

/**
 * Local copy of the last successful GET /recipes and GET /pantry (US-30, ADR-0005).
 * One copy per device; it is removed when the user signs out or the session expires.
 * The copy is only read while the server is unreachable; it is never written offline.
 */

/** The part of the Web Storage API the cache uses; tests inject an in-memory one. */
export type OfflineStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

/** Stored data with the time of the successful load it comes from. */
export type CachedCopy<T> = { data: T; savedAt: Date };

const LEGACY_KEYS = ["jausi.offline.recipes", "jausi.offline.pantry"];
const RECIPES_KEY = "jausi.offline.v2.recipes";
const PANTRY_KEY = "jausi.offline.v2.pantry";
/** Written with a timestamp on every sign-out so other tabs sign out as well. */
const SIGNOUT_KEY = "jausi.signout";
/** Present while an offline logout still has to be sent to the server. */
const PENDING_LOGOUT_KEY = "jausi.logout.pending";

/** undefined: not chosen yet, use the default storage. */
let chosen: OfflineStorage | null | undefined;

function defaultStorage(): OfflineStorage | null {
  try {
    // Accessing localStorage can throw (blocked site data); it is missing outside browsers.
    return (globalThis.localStorage as OfflineStorage | undefined) ?? null;
  } catch {
    return null;
  }
}

function storage(): OfflineStorage | null {
  if (chosen === undefined) chosen = defaultStorage();
  return chosen;
}

/** Replaces the storage (tests); null means "no storage available". */
export function setOfflineStorage(next: OfflineStorage | null): void {
  chosen = next;
}

/** A copy older than this is not shown and is removed (7 days). */
export const MAX_COPY_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Replaces the clock used for the age check (tests); null restores `new Date()`. */
export function setOfflineClock(next: (() => Date) | null): void {
  clock = next;
}

let clock: (() => Date) | null = null;

function now(): Date {
  return clock ? clock() : new Date();
}

/** true when the server could not be reached, so the local copy may be shown. */
export function isUnreachable(result: ApiResult<unknown>): boolean {
  if (result.ok) return false;
  return result.kind === "offline" || UNREACHABLE_STATUS.has(result.status);
}

/** For tests: back to the default storage (globalThis.localStorage when available). */
export function resetOfflineStorage(): void {
  chosen = undefined;
}

/**
 * Time of the copy written last in this tab: the data a page loaded live just before the
 * connection was lost. Null when nothing was written or the copy was removed.
 */
export const lastSavedAt = ref<Date | null>(null);

function save(key: string, data: unknown, now: Date): void {
  // Nobody signed in (e.g. a late response after logout): nothing may be stored.
  const owner = useSession().email.value;
  const accountId = useSession().accountId.value;
  if (owner === null || !validAccountId(accountId)) return;
  try {
    storage()?.setItem(
      key,
      JSON.stringify({
        savedAt: now.toISOString(),
        owner,
        accountId,
        // The avatar rides along, so the header shows it after an offline reload (#174).
        avatar: useSession().avatar.value,
        data,
      }),
    );
    lastSavedAt.value = now;
  } catch {
    // Full or blocked storage: offline reading is simply not available.
  }
}

/** Recipes saved before contract 0.7.0 lack servings and preparationMinutes; they read as null. */
function normalize(key: string, data: unknown[]): unknown[] {
  if (key !== RECIPES_KEY) return data;
  return data.map((item) =>
    typeof item === "object" && item !== null
      ? { servings: null, preparationMinutes: null, ...item }
      : item,
  );
}

function read<T>(key: string): CachedCopy<T> | null {
  try {
    const raw = storage()?.getItem(key);
    if (raw == null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { savedAt, accountId, data } = parsed as {
      savedAt?: unknown;
      accountId?: unknown;
      data?: unknown;
    };
    if (typeof savedAt !== "string" || !Array.isArray(data)) return null;
    if (!validAccountId(accountId)) {
      // Copy from before owner binding: its owner is unknown, so it is dropped.
      storage()?.removeItem(key);
      return null;
    }
    const current = useSession().accountId.value;
    if (current === null) return null;
    if (current !== accountId) {
      storage()?.removeItem(key);
      return null;
    }
    const time = new Date(savedAt);
    if (Number.isNaN(time.getTime())) return null;
    if (now().getTime() - time.getTime() > MAX_COPY_AGE_MS) {
      storage()?.removeItem(key);
      return null;
    }
    return { data: normalize(key, data) as T, savedAt: time };
  } catch {
    return null;
  }
}

export function saveRecipes(data: Recipe[], now: Date): void {
  save(RECIPES_KEY, data, now);
}

export function savePantry(data: PantryItem[], now: Date): void {
  save(PANTRY_KEY, data, now);
}

/** The stored archive, or null when there is none, it is unreadable or storage fails. */
export function readRecipes(): CachedCopy<Recipe[]> | null {
  removeLegacyCopies();
  return read<Recipe[]>(RECIPES_KEY);
}

/** The stored pantry, or null when there is none, it is unreadable or storage fails. */
export function readPantry(): CachedCopy<PantryItem[]> | null {
  removeLegacyCopies();
  return read<PantryItem[]>(PANTRY_KEY);
}

/**
 * Owner of the local copy: the account last signed in on this device; the copy goes on every
 * sign-out. Null when there is no readable copy.
 */
function cachedIdentity(): { accountId: string; email: string } | null {
  let found: { accountId: string; email: string } | null = null;
  for (const key of [PANTRY_KEY, RECIPES_KEY]) {
    try {
      const raw = storage()?.getItem(key);
      if (raw == null) continue;
      const value = JSON.parse(raw);
      const time = Date.parse(value.savedAt);
      if (
        !validAccountId(value.accountId) ||
        typeof value.owner !== "string" ||
        !Number.isFinite(time) ||
        time > now().getTime() ||
        now().getTime() - time > MAX_COPY_AGE_MS
      )
        continue;
      if (found && found.accountId !== value.accountId) {
        clear();
        return null;
      }
      found = { accountId: value.accountId, email: value.owner };
    } catch {
      /* An unreadable copy cannot establish an identity. */
    }
  }
  return found;
}

export function lastOwner(): string | null {
  return cachedIdentity()?.email ?? null;
}

function removeLegacyCopies(): void {
  for (const key of LEGACY_KEYS) {
    try {
      storage()?.removeItem(key);
    } catch {
      /* Storage is optional. */
    }
  }
}

function parseAvatar(raw: string | null | undefined): Avatar {
  if (raw == null) return null;
  const { accountId, avatar } = JSON.parse(raw) as {
    accountId?: unknown;
    avatar?: unknown;
  };
  const current = useSession().accountId.value;
  if (!validAccountId(accountId) || current !== accountId) return null;
  return typeof avatar === "string" ? (avatar as Avatar) : null;
}

/** The avatar last saved on this device: from the tab, else from a copy of the data. */
function readAvatarCopy(): Avatar {
  try {
    const own = tabStorage()?.getItem(TAB_AVATAR_KEY);
    if (own != null) return parseAvatar(own);
    for (const key of [PANTRY_KEY, RECIPES_KEY]) {
      const found = parseAvatar(storage()?.getItem(key));
      if (found !== null) return found;
    }
  } catch {
    // Unreadable copy: the initial is shown.
  }
  return null;
}

function writeAvatarCopy(avatar: Avatar): void {
  const owner = useSession().email.value;
  const accountId = useSession().accountId.value;
  if (owner === null || !validAccountId(accountId)) return;
  try {
    tabStorage()?.setItem(
      TAB_AVATAR_KEY,
      JSON.stringify({ owner, accountId, avatar }),
    );
  } catch {
    // Blocked storage: the copy of the data still carries it.
  }
}

/** Key of the signed-in e-mail in the session storage of the tab. */
const TAB_EMAIL_KEY = "jausi.session.v2.identity";
const TAB_AVATAR_KEY = "jausi.session.v2.avatar";

/**
 * The e-mail is also kept in the session storage of the tab: right after login the local copy
 * may not be written yet, and the device storage must hold nothing but the copy (US-30 AK 3).
 */
function tabStorage(): OfflineStorage | null {
  try {
    return (globalThis.sessionStorage as OfflineStorage | undefined) ?? null;
  } catch {
    return null;
  }
}

function readTabEmail(): string | null {
  try {
    const raw = tabStorage()?.getItem(TAB_EMAIL_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    return validAccountId(value.accountId) && typeof value.email === "string"
      ? value.email
      : null;
  } catch {
    return null;
  }
}

function writeTabEmail(email: string | null): void {
  try {
    if (email === null) {
      tabStorage()?.removeItem(TAB_EMAIL_KEY);
      tabStorage()?.removeItem(TAB_AVATAR_KEY);
    } else if (validAccountId(useSession().accountId.value))
      tabStorage()?.setItem(
        TAB_EMAIL_KEY,
        JSON.stringify({ email, accountId: useSession().accountId.value }),
      );
    else tabStorage()?.removeItem(TAB_EMAIL_KEY);
  } catch {
    // Blocked storage: after a reload the navigation relies on the copy or GET /session.
  }
}

/** Removes the whole local copy; never throws. */
export function clear(): void {
  lastSavedAt.value = null;
  for (const key of [...LEGACY_KEYS, RECIPES_KEY, PANTRY_KEY]) {
    try {
      storage()?.removeItem(key);
    } catch {
      // Nothing more can be done; a blocked storage holds no readable copy either.
    }
  }
}

function signalSignOut(): void {
  try {
    storage()?.setItem(SIGNOUT_KEY, String(Date.now()));
  } catch {
    // Other tabs then keep their state until they notice the missing session.
  }
}

/** Clears the copy whenever the user is signed out (logout, deleted account, expired session). */
export function registerOfflineCleanup(): void {
  removeLegacyCopies();
  onSignOut(clear);
  onLocalSignOut(signalSignOut);
  setPendingLogoutStore({
    isPending: () => {
      try {
        return storage()?.getItem(PENDING_LOGOUT_KEY) != null;
      } catch {
        return false;
      }
    },
    set: (pending) => {
      try {
        if (pending) storage()?.setItem(PENDING_LOGOUT_KEY, "1");
        else storage()?.removeItem(PENDING_LOGOUT_KEY);
      } catch {
        // Blocked storage: the server session simply expires on its own.
      }
    },
  });
  setKnownEmailStore({
    read: () => readTabEmail() ?? lastOwner(),
    readAccountId: () => {
      try {
        const raw = tabStorage()?.getItem(TAB_EMAIL_KEY);
        if (raw) {
          const value = JSON.parse(raw);
          if (validAccountId(value.accountId)) return value.accountId;
        }
      } catch {
        /* Fall back to the versioned data copy. */
      }
      return cachedIdentity()?.accountId ?? null;
    },
    write: writeTabEmail,
    readAvatar: readAvatarCopy,
    writeAvatar: writeAvatarCopy,
  });
  if (typeof window !== "undefined") listenForSignOutInOtherTabs(window);
}

/**
 * Signs this tab out locally when another tab clears the copy or signs out
 * (a `storage` event for the removed copy or a cleared storage).
 */
export function listenForSignOutInOtherTabs(
  target: Pick<EventTarget, "addEventListener">,
): void {
  target.addEventListener("storage", (event) => {
    const { key } = event as unknown as StorageEvent;
    // No signal back: the tab that signed out has already informed all others.
    if (key === null || key === SIGNOUT_KEY) clearSession({ signal: false });
  });
}
