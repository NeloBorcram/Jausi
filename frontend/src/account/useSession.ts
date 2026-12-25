import { ref, type Ref } from "vue";
import {
  authenticationChanged,
  holdOnUnauthenticated,
  request,
  type ApiResult,
  type ErrorCode,
  type FieldError,
} from "../api/client";
import { isUnreachable } from "../offline/offlineCache";
import type { components } from "../api/schema";

/** Mascot figure code of the account; null shows the initial (#174). */
export type Avatar = components["schemas"]["Avatar"];

/**
 * Signed-in state and the account actions of US-23 (register), US-24 (login, logout)
 * and US-26 (delete account). The state is shared by the whole app.
 */

/** Outcome of an account action; the UI translates codes and reasons (ADR-0006). */
export type AccountOutcome =
  | { ok: true }
  | { ok: false; kind: "offline" }
  | {
      ok: false;
      kind: "error";
      /** Contract error code, e.g. LOGIN_FAILED or CONFLICT. */
      code: ErrorCode;
      /** Reason per input field, e.g. { email: "INVALID_EMAIL" }. */
      fields: Record<string, FieldError["reason"]>;
    };

/**
 * What is known about the session: "unknown" while GET /session is pending or could not be
 * answered (offline, server error); only "signedOut" may show the login and register links.
 */
export type SessionState = "signedIn" | "signedOut" | "unknown";

export type Session = {
  /** Three-valued session state; starts as "unknown". */
  state: Ref<SessionState>;
  /** Normalized e-mail of the signed-in account; the last known one while the state is unknown. */
  email: Ref<string | null>;
  /** Stable server-assigned business identity; never a request authorization input. */
  accountId: Ref<string | null>;
  /** Chosen avatar of the account; null shows the initial. The last known one while the state is unknown. */
  avatar: Ref<Avatar>;
  /** PUT /account/avatar: shows the choice at once and takes it back when saving fails. */
  setAvatar: (next: Avatar) => Promise<AccountOutcome>;
  /** GET /session: restores the signed-in state after a page reload. */
  load: () => Promise<AccountOutcome>;
  register: (email: string, password: string) => Promise<AccountOutcome>;
  login: (email: string, password: string) => Promise<AccountOutcome>;
  logout: () => Promise<AccountOutcome>;
};

const email = ref<string | null>(null);
const accountId = ref<string | null>(null);

export function validAccountId(value: unknown): value is string {
  return typeof value === "string" && /^[1-9][0-9]{0,18}$/.test(value);
}
const avatar = ref<Avatar>(null);
const state = ref<SessionState>("unknown");
/** Changes even when a new login has the same e-mail. Never persisted. */
export const sessionRevision = ref(0);
let signOutHandlers: (() => void)[] = [];
let localSignOutHandlers: (() => void)[] = [];

/** Where the "server logout still pending" marker lives; set by the offline module. */
export type PendingLogoutStore = {
  isPending: () => boolean;
  set: (pending: boolean) => void;
};
let pendingLogout: PendingLogoutStore | null = null;

/**
 * The last known e-mail on this device, so a reload while offline or while GET /session is
 * pending still shows the account navigation. Set by the offline module; emptied on every sign-out.
 */
export type KnownEmailStore = {
  read: () => string | null;
  readAccountId?: () => string | null;
  write: (email: string | null) => void;
  /** The avatar last saved for the known e-mail on this device (offline copy). */
  readAvatar?: () => Avatar;
  writeAvatar?: (avatar: Avatar) => void;
};
let knownEmail: KnownEmailStore | null = null;

/** Registers the storage of the last known e-mail (kept out of this module to avoid an import cycle). */
export function setKnownEmailStore(store: KnownEmailStore | null): void {
  knownEmail = store;
}

/** Registers the storage of the pending-logout marker (kept out of this module to avoid an import cycle). */
export function setPendingLogoutStore(store: PendingLogoutStore | null): void {
  pendingLogout = store;
}

/** Registers a handler run only when this tab signs out itself (not on login or when another tab signed out). */
export function onLocalSignOut(handler: () => void): void {
  localSignOutHandlers.push(handler);
}

/** Registers cleanup of client-side data (pantry, recipes) run whenever the user is signed out. */
export function onSignOut(handler: () => void): void {
  signOutHandlers.push(handler);
}

/** Signs out locally and runs all cleanup handlers (logout and account deletion). */
export function clearSession(options: { signal?: boolean } = {}): void {
  signOutLocally();
  runCleanup();
  if (options.signal !== false) {
    for (const handler of localSignOutHandlers) handler();
  }
}

function rememberAvatar(next: Avatar): void {
  avatar.value = next;
  knownEmail?.writeAvatar?.(next);
}

function signOutLocally(): void {
  accountId.value = null;
  email.value = null;
  avatar.value = null;
  state.value = "signedOut";
  knownEmail?.write(null);
}

function runCleanup(): void {
  authenticationChanged();
  sessionRevision.value++;
  for (const handler of signOutHandlers) handler();
}

/**
 * The session expired on a page that keeps its input: the account is forgotten and its local
 * data removed, but the navigation stays, since the user may sign in again in another tab.
 */
export function expireKeepingPage(): void {
  accountId.value = null;
  email.value = null;
  avatar.value = null;
  state.value = "unknown";
  knownEmail?.write(null);
  runCleanup();
}

/** Adopts the account the server reported for this tab's session; another account starts clean. */
export function confirmAccount(
  address: string,
  chosen?: Avatar,
  identity?: string,
): void {
  const nextId = validAccountId(identity) ? identity : null;
  if (
    (accountId.value !== null && accountId.value !== nextId) ||
    (nextId === null && email.value !== null && email.value !== address)
  )
    runCleanup();
  accountId.value = nextId;
  email.value = address;
  if (chosen !== undefined) rememberAvatar(chosen);
  state.value = "signedIn";
  knownEmail?.write(address);
}

/**
 * Back on a tab that takes itself to be signed out: another tab may have signed in. A 401
 * changes nothing, so the page stays as it is and no other tab is told to sign out.
 */
export async function recheckSignedOut(): Promise<void> {
  const signedOut = () => state.value !== "signedIn" && email.value === null;
  // A logout still pending must not be undone by the session the server still has.
  if (!signedOut() || pendingLogout?.isPending()) return;
  const release = holdOnUnauthenticated();
  const result = await request("get", "/session");
  release();
  if (result.ok && signedOut())
    confirmAccount(
      result.data.email,
      result.data.avatar,
      result.data.accountId,
    );
}

/** For tests: forgets state and registered cleanup handlers. */
export function resetSession(): void {
  authenticationChanged();
  sessionRevision.value++;
  accountId.value = null;
  email.value = null;
  avatar.value = null;
  state.value = "unknown";
  signOutHandlers = [];
  localSignOutHandlers = [];
  pendingLogout = null;
  knownEmail = null;
}

/** Converts a failed API result into an outcome; the 409 on register means a duplicate e-mail. */
export function toOutcome(
  result: Extract<ApiResult<unknown>, { ok: false }>,
  conflictField?: string,
): AccountOutcome {
  if (result.kind === "offline") return { ok: false, kind: "offline" };
  const { code, fields } = result.error;
  const byField: Record<string, FieldError["reason"]> = {};
  for (const item of fields) byField[item.field] = item.reason;
  if (code === "CONFLICT" && conflictField) {
    byField[conflictField] = "DUPLICATE";
  }
  return { ok: false, kind: "error", code, fields: byField };
}

async function signIn(
  result: ApiResult<{ email: string; avatar?: Avatar; accountId?: string }>,
  conflictField?: string,
): Promise<AccountOutcome> {
  if (!result.ok) return toOutcome(result, conflictField);
  confirmAccount(
    result.data.email,
    result.data.avatar ?? null,
    result.data.accountId,
  );
  return { ok: true };
}

/**
 * Login and registration: data left on the device may belong to another person,
 * so it is removed before the new session starts (US-30 AK 3).
 */
async function startNewSession(
  result: ApiResult<{ email: string; avatar?: Avatar; accountId?: string }>,
  conflictField?: string,
): Promise<AccountOutcome> {
  if (result.ok) {
    runCleanup();
    pendingLogout?.set(false);
  }
  return signIn(result, conflictField);
}

/** What the account page does after a logout attempt. */
export type LogoutFollowUp = { leave: boolean; localOnlyHint: boolean };

export function describeLogout(outcome: AccountOutcome): LogoutFollowUp {
  if (outcome.ok) return { leave: true, localOnlyHint: false };
  if (outcome.kind === "offline") return { leave: true, localOnlyHint: true };
  return { leave: false, localOnlyHint: false };
}

/**
 * Sends the DELETE /session that an offline logout could not send.
 * Returns a failed outcome while it still cannot be sent; null when nothing is pending or it is done.
 */
async function finishPendingLogout(): Promise<AccountOutcome | null> {
  if (!pendingLogout?.isPending()) return null;
  const result = await request("delete", "/session");
  // Any answer from the server settles it (success, 401, other HTTP errors).
  if (result.ok || !isUnreachable(result)) {
    pendingLogout.set(false);
    return null;
  }
  // The local sign-out stands, even though the server does not know yet.
  signOutLocally();
  return toOutcome(result);
}

export function useSession(): Session {
  return {
    state,
    email,
    accountId,
    load: async () => {
      // Until the server answers, the last known account stays visible (state "unknown").
      if (email.value === null) {
        const knownId = knownEmail?.readAccountId?.();
        accountId.value = validAccountId(knownId) ? knownId : null;
        email.value = knownEmail?.read() ?? null;
        if (email.value !== null)
          avatar.value = knownEmail?.readAvatar?.() ?? null;
      }
      const pending = await finishPendingLogout();
      if (pending) return pending;
      const result = await request("get", "/session");
      if (!result.ok) {
        if (result.kind === "error" && result.status === 401) {
          signOutLocally();
        } else {
          // Offline or a server error says nothing about the session.
          state.value = "unknown";
        }
        return toOutcome(result);
      }
      return signIn(result);
    },
    avatar,
    setAvatar: async (next) => {
      const address = email.value;
      const revision = sessionRevision.value;
      const stale: AccountOutcome = {
        ok: false,
        kind: "error",
        code: "UNAUTHENTICATED",
        fields: {},
      };
      if (state.value !== "signedIn" || address === null) return stale;
      const before = avatar.value;
      avatar.value = next;
      const result = await request("put", "/account/avatar", {
        body: { avatar: next },
      });
      // A response belongs only to the session that started this save.
      if (
        sessionRevision.value !== revision ||
        email.value !== address ||
        state.value !== "signedIn"
      )
        return stale;
      if (!result.ok) {
        avatar.value = before;
        return toOutcome(result);
      }
      rememberAvatar(result.data.avatar);
      return { ok: true };
    },
    register: async (address, password) => {
      // Session cookies can change before the new response body has been read.
      authenticationChanged();
      return startNewSession(
        (await request("post", "/account", {
          body: { email: address, password },
        })) as ApiResult<{
          email: string;
          avatar?: Avatar;
          accountId?: string;
        }>,
        "email",
      );
    },
    login: async (address, password) => {
      authenticationChanged();
      return startNewSession(
        (await request("post", "/session", {
          body: { email: address, password },
        })) as ApiResult<{
          email: string;
          avatar?: Avatar;
          accountId?: string;
        }>,
      );
    },
    logout: async () => {
      // Known to be offline: no request; the server ends the session by itself and the
      // marker makes the logout up for when the connection is back (#173).
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        pendingLogout?.set(true);
        clearSession();
        return { ok: false, kind: "offline" };
      }
      const result = await request("delete", "/session");
      if (!result.ok) {
        if (result.kind === "offline") {
          // No network: the device still must not keep the data of a signed-out user.
          pendingLogout?.set(true);
          clearSession();
          return toOutcome(result);
        }
        // 401: the session was already gone, so signing out locally is correct
        if (result.status !== 401) return toOutcome(result);
      }
      clearSession();
      return { ok: true };
    },
  };
}
