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

export function createAdminUserStatus(
  session: Pick<Session, "state" | "email">,
  permissions: Readonly<Ref<unknown>>,
  target: Readonly<Ref<unknown>>,
  submit: (accountId: number, enabled: boolean) => Promise<unknown>,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
) {
  const status = ref<Status>("idle");
  let generation = 0;
  let desired: boolean | null = null;
  let prepared: Target | null = null;
  const allowed = computed(() => {
    if (
      session.state.value !== "signedIn" ||
      !session.email.value ||
      offline.value ||
      !permissions.value ||
      typeof permissions.value !== "object"
    )
      return false;
    const grant = permissions.value as Record<string, unknown>;
    const row = readTarget(target.value);
    if (
      !row ||
      row.email.toLowerCase() === session.email.value.toLowerCase() ||
      grant.adminConsole !== true ||
      grant.adminUsers !== true ||
      grant.adminActions !== true ||
      !Array.isArray(grant.roles) ||
      !grant.roles.includes("USER") ||
      !grant.roles.every((role) => typeof role === "string" && ROLES.has(role))
    )
      return false;
    return (
      grant.roles.includes("OWNER") ||
      (grant.roles.includes("ADMIN") &&
        row.roles.every((role) => role === "USER"))
    );
  });

  function invalidate(): void {
    generation++;
    desired = null;
    prepared = null;
    status.value = "idle";
  }
  watch(
    [session.state, session.email, permissions, target, revision, offline],
    invalidate,
    { flush: "sync", deep: true },
  );

  function prepare(enabled: boolean): void {
    if (!allowed.value || !["idle", "failed"].includes(status.value)) return;
    const row = readTarget(target.value);
    if (!row || typeof enabled !== "boolean" || row.enabled === enabled) return;
    desired = enabled;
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
      row.enabled === desired
    )
      return;
    const run = generation;
    const accountId = row.accountId;
    const enabled = desired;
    status.value = "saving";
    desired = null;
    prepared = null;
    try {
      const value = await submit(accountId, enabled);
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
    status: readonly(status),
    prepare,
    cancel,
    confirm,
    invalidate,
  };
}
