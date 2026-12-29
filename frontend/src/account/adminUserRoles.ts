import { computed, readonly, ref, watch, type Ref } from "vue";
import type { Session } from "./useSession";

const ROLES = new Set(["USER", "OWNER", "ADMIN", "MODERATOR", "DEV"]);
type Target = {
  accountId: number;
  email: string;
  enabled: boolean;
  roles: string[];
};
type Status =
  "idle" | "confirming" | "saving" | "complete" | "pending" | "busy" | "failed";

function readTarget(value: unknown): Target | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    !Number.isSafeInteger(row.accountId) ||
    (row.accountId as number) <= 0 ||
    typeof row.email !== "string" ||
    !row.email ||
    typeof row.enabled !== "boolean" ||
    !Array.isArray(row.roles) ||
    !row.roles.includes("USER") ||
    !row.roles.every((role) => typeof role === "string" && ROLES.has(role))
  )
    return null;
  return {
    accountId: row.accountId as number,
    email: row.email,
    enabled: row.enabled,
    roles: [...row.roles] as string[],
  };
}

export function createAdminUserRoles(
  session: Pick<Session, "state" | "email">,
  permissions: Readonly<Ref<unknown>>,
  target: Readonly<Ref<unknown>>,
  submit: (
    accountId: number,
    role: string,
    granted: boolean,
  ) => Promise<unknown>,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
) {
  const status = ref<Status>("idle");
  const selection = ref<{ role: string; granted: boolean } | null>(null);
  let generation = 0;
  let desired: { role: string; granted: boolean } | null = null;
  let prepared: Target | null = null;
  const availableRoles = computed<readonly string[]>(() => {
    if (
      session.state.value !== "signedIn" ||
      !session.email.value ||
      offline.value ||
      !permissions.value ||
      typeof permissions.value !== "object"
    )
      return [];
    const grant = permissions.value as Record<string, unknown>;
    const row = readTarget(target.value);
    if (
      !row ||
      row.email.toLowerCase() === session.email.value.toLowerCase() ||
      grant.adminConsole !== true ||
      grant.adminUsers !== true ||
      grant.adminRoles !== true ||
      !Array.isArray(grant.roles) ||
      !grant.roles.includes("USER") ||
      !grant.roles.every((role) => typeof role === "string" && ROLES.has(role))
    )
      return [];
    if (grant.roles.includes("OWNER"))
      return ["ADMIN", "MODERATOR", "DEV", "OWNER"];
    if (
      grant.roles.includes("ADMIN") &&
      row.roles.every((role) => role === "USER" || role === "MODERATOR")
    )
      return ["MODERATOR"];
    return [];
  });
  const allowed = computed(() => availableRoles.value.length > 0);

  function invalidate(): void {
    generation++;
    desired = null;
    selection.value = null;
    prepared = null;
    status.value = "idle";
  }
  watch(
    [session.state, session.email, permissions, target, revision, offline],
    invalidate,
    { flush: "sync", deep: true },
  );

  function prepare(role: string, granted: boolean): void {
    if (!allowed.value || !["idle", "failed"].includes(status.value)) return;
    const row = readTarget(target.value);
    if (
      !row ||
      !availableRoles.value.includes(role) ||
      typeof granted !== "boolean" ||
      row.roles.includes(role) === granted ||
      (granted && !row.enabled)
    )
      return;
    desired = { role, granted };
    selection.value = { ...desired };
    prepared = row;
    status.value = "confirming";
  }
  function cancel(): void {
    if (status.value === "confirming") invalidate();
  }
  async function confirm(): Promise<void> {
    if (
      status.value !== "confirming" ||
      !allowed.value ||
      desired === null ||
      !prepared
    )
      return;
    const row = readTarget(target.value);
    if (
      !row ||
      row.accountId !== prepared.accountId ||
      row.enabled !== prepared.enabled ||
      row.roles.includes(desired.role) === desired.granted
    )
      return;
    const run = generation;
    const accountId = row.accountId;
    const change = desired;
    status.value = "saving";
    desired = null;
    prepared = null;
    try {
      const value = await submit(accountId, change.role, change.granted);
      if (run !== generation || !allowed.value) return;
      const outcome =
        value && typeof value === "object" && Object.keys(value).length === 1
          ? (value as Record<string, unknown>).outcome
          : null;
      status.value =
        outcome === "COMPLETE"
          ? "complete"
          : outcome === "CONFIRMED_FAILURE"
            ? "failed"
            : outcome === "BUSY"
              ? "busy"
              : "pending";
    } catch {
      if (run === generation && allowed.value) status.value = "pending";
    }
  }
  return {
    allowed,
    availableRoles,
    selection: readonly(selection),
    status: readonly(status),
    prepare,
    cancel,
    confirm,
    invalidate,
  };
}
