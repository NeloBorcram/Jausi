import { ref, type Ref } from "vue";
import type { ErrorCode, FieldError } from "../api/client";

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

export type Session = {
  /** Normalized e-mail of the signed-in account; null when signed out or unknown. */
  email: Ref<string | null>;
  /** GET /session: restores the signed-in state after a page reload. */
  load: () => Promise<AccountOutcome>;
  register: (email: string, password: string) => Promise<AccountOutcome>;
  login: (email: string, password: string) => Promise<AccountOutcome>;
  logout: () => Promise<AccountOutcome>;
};

const email = ref<string | null>(null);

/** Registers cleanup of client-side data (pantry, recipes) run whenever the user is signed out. */
export function onSignOut(handler: () => void): void {
  void handler;
  throw new Error("not implemented");
}

/** Signs out locally and runs all cleanup handlers (logout and account deletion). */
export function clearSession(): void {
  throw new Error("not implemented");
}

/** For tests: forgets state and registered cleanup handlers. */
export function resetSession(): void {
  email.value = null;
}

export function useSession(): Session {
  return {
    email,
    load: () => Promise.reject(new Error("not implemented")),
    register: () => Promise.reject(new Error("not implemented")),
    login: () => Promise.reject(new Error("not implemented")),
    logout: () => Promise.reject(new Error("not implemented")),
  };
}
