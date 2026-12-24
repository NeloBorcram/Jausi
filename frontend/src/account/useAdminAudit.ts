import { computed, readonly, ref, watch, type Ref } from "vue";
import { canOpenAdminConsole } from "./useAdminAccess";
import type { Session } from "./useSession";
import type { ApiResult, ResponseData } from "../api/client";

type Events = ResponseData<"/admin/audit", "get">;
type AuditEvent = Events[number];
type Status = "idle" | "loading" | "ready" | "unavailable";

const AUDIT_ROLES = new Set(["OWNER", "ADMIN", "MODERATOR"]);
const ACTIONS = new Set([
  "ROLE_CHANGE",
  "ACCOUNT_SUSPEND",
  "INVITATION_CREATE",
  "AUDIT_READ",
  "USER_DIRECTORY_READ",
]);
const OUTCOMES = new Set(["SUCCESS", "FAILURE", "DENIED"]);

/** Only the server determines the effective role and the audit result scope. */
export function canReadAdminAudit(value: unknown): boolean {
  return (
    canOpenAdminConsole(value) &&
    (value as { roles: string[] }).roles.some((role) => AUDIT_ROLES.has(role))
  );
}

function isAuditEvent(value: unknown): value is AuditEvent {
  if (typeof value !== "object" || value === null) return false;
  const event = value as AuditEvent;
  return (
    Number.isSafeInteger(event.id) &&
    Number.isSafeInteger(event.actorAccountId) &&
    (event.targetAccountId === null ||
      Number.isSafeInteger(event.targetAccountId)) &&
    ACTIONS.has(event.action) &&
    typeof event.occurredAt === "string" &&
    Number.isFinite(Date.parse(event.occurredAt)) &&
    OUTCOMES.has(event.outcome)
  );
}

/** An empty filter matches every returned row; otherwise require an exact canonical ID. */
function matchesAccountId(filter: string, id: number | null): boolean {
  return (
    filter === "" ||
    (id !== null && Number.isSafeInteger(id) && id > 0 && filter === String(id))
  );
}

export function createAdminAudit(
  session: Pick<Session, "state" | "email">,
  permissions: Readonly<Ref<unknown>>,
  loadAudit: () => Promise<ApiResult<Events>>,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
) {
  const rows = ref<Events>([]);
  const status = ref<Status>("idle");
  const actionFilter = ref<AuditEvent["action"] | "">("");
  const outcomeFilter = ref<AuditEvent["outcome"] | "">("");
  const actorFilter = ref("");
  const targetFilter = ref("");
  const visibleRows = computed(() =>
    rows.value.filter(
      (event) =>
        (!actionFilter.value || event.action === actionFilter.value) &&
        (!outcomeFilter.value || event.outcome === outcomeFilter.value) &&
        matchesAccountId(actorFilter.value, event.actorAccountId) &&
        matchesAccountId(targetFilter.value, event.targetAccountId),
    ),
  );
  const loading = computed(() => status.value === "loading");
  const allowed = computed(
    () =>
      session.state.value === "signedIn" &&
      !!session.email.value &&
      !offline.value &&
      canReadAdminAudit(permissions.value),
  );
  let generation = 0;

  function invalidate(): void {
    generation++;
    rows.value = [];
    actionFilter.value =
      outcomeFilter.value =
      actorFilter.value =
      targetFilter.value =
        "";
    status.value = "idle";
  }

  watch(
    [session.state, session.email, permissions, revision, offline],
    invalidate,
    { flush: "sync" },
  );

  async function refresh(): Promise<void> {
    invalidate();
    if (!allowed.value) return;
    const current = generation;
    status.value = "loading";
    try {
      const result = await loadAudit();
      if (current !== generation || !allowed.value) return;
      if (
        !result.ok ||
        !Array.isArray(result.data) ||
        !result.data.every(isAuditEvent)
      ) {
        status.value = "unavailable";
        return;
      }
      // Only contract fields remain in the page's transient state.
      rows.value = result.data.map(
        ({
          id,
          actorAccountId,
          targetAccountId,
          action,
          occurredAt,
          outcome,
        }) => ({
          id,
          actorAccountId,
          targetAccountId,
          action,
          occurredAt,
          outcome,
        }),
      );
      status.value = "ready";
    } catch {
      if (current === generation) status.value = "unavailable";
    }
  }

  return {
    allowed,
    rows: readonly(rows),
    visibleRows,
    actionFilter,
    outcomeFilter,
    actorFilter,
    targetFilter,
    loading,
    status: readonly(status),
    refresh,
    invalidate,
  };
}
