import { readonly, ref, watch, type Ref } from "vue";
import { isOffline, request } from "../api/client";
import { sessionRevision, useSession, type Session } from "./useSession";

const PRIVILEGED = new Set(["OWNER", "ADMIN", "MODERATOR", "DEV"]);
const ROLES = new Set(["USER", ...PRIVILEGED]);

/** UI affordance only. Every future administrative action must authorize independently. */
export function canOpenAdminConsole(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const { adminConsole, roles } = value as Record<string, unknown>;
  return (
    adminConsole === true &&
    Array.isArray(roles) &&
    roles.every(
      (role: unknown) => typeof role === "string" && ROLES.has(role),
    ) &&
    roles.includes("USER") &&
    roles.some((role: string) => PRIVILEGED.has(role))
  );
}

export function createAdminAccess(
  session: Pick<Session, "state" | "email">,
  loadPermissions: () => Promise<unknown>,
  revision?: Readonly<Ref<number>>,
) {
  const allowed = ref(false);
  const permissions = ref<unknown>(null);
  const checking = ref(false);
  let generation = 0;

  function invalidate(): void {
    generation++;
    permissions.value = null;
    allowed.value = false;
    checking.value = false;
  }

  watch([session.state, session.email], invalidate, { flush: "sync" });
  if (revision) watch(revision, invalidate, { flush: "sync" });

  async function refresh(): Promise<boolean> {
    invalidate();
    if (session.state.value !== "signedIn" || !session.email.value)
      return false;
    const thisGeneration = generation;
    checking.value = true;
    try {
      const data = await loadPermissions();
      if (thisGeneration !== generation) return false;
      allowed.value = canOpenAdminConsole(data);
      if (allowed.value) permissions.value = data;
      return allowed.value;
    } catch {
      return false;
    } finally {
      if (thisGeneration === generation) checking.value = false;
    }
  }

  return {
    allowed: readonly(allowed),
    permissions: readonly(permissions),
    checking: readonly(checking),
    refresh,
    invalidate,
  };
}

// Only transient state; never use the offline account copy for administrative permissions.
const access = createAdminAccess(
  useSession(),
  async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false)
      return null;
    const result = await request("get", "/auth/permissions");
    return result?.ok ? result.data : null;
  },
  sessionRevision,
);
watch(
  isOffline,
  (offline) => {
    if (offline) access.invalidate();
  },
  { flush: "sync" },
);

export function useAdminAccess() {
  return access;
}
