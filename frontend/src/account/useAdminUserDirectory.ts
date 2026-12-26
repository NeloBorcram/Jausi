import { computed, readonly, ref, watch, type Ref } from "vue";
import { canOpenAdminConsole } from "./useAdminAccess";
import type { Session } from "./useSession";
import type { ApiResult, ResponseData } from "../api/client";

type Directory = ResponseData<"/admin/users", "get">;
type DirectoryUser = Directory["users"][number];
type Status = "idle" | "loading" | "ready" | "unavailable";

const LIMIT = 25;
const DIRECTORY_ROLES = new Set(["OWNER", "ADMIN"]);
const ROLES = new Set(["USER", "OWNER", "ADMIN", "MODERATOR", "DEV"]);

/** Role preview only: every request must be authorized again by the server. */
export function canReadAdminUsers(value: unknown): boolean {
  return (
    canOpenAdminConsole(value) &&
    (value as { adminUsers?: unknown }).adminUsers === true &&
    (value as { roles: string[] }).roles.some((role) =>
      DIRECTORY_ROLES.has(role),
    )
  );
}

export function validUserQuery(query: string): boolean {
  const length = query.trim().length;
  return length >= 2 && length <= 254;
}

export function isDirectoryUser(value: unknown): value is DirectoryUser {
  if (typeof value !== "object" || value === null) return false;
  const user = value as DirectoryUser;
  return (
    Number.isSafeInteger(user.accountId) &&
    user.accountId > 0 &&
    typeof user.email === "string" &&
    user.email.length > 0 &&
    user.email.length <= 254 &&
    typeof user.enabled === "boolean" &&
    Array.isArray(user.roles) &&
    user.roles.includes("USER") &&
    user.roles.every((role) => typeof role === "string" && ROLES.has(role)) &&
    new Set(user.roles).size === user.roles.length
  );
}

function isDirectory(value: unknown): value is Directory {
  if (typeof value !== "object" || value === null) return false;
  const data = value as Directory;
  return (
    typeof data.truncated === "boolean" &&
    Array.isArray(data.users) &&
    data.users.length <= LIMIT &&
    data.users.every(isDirectoryUser) &&
    new Set(data.users.map((user) => user.accountId)).size === data.users.length
  );
}

export function createAdminUserDirectory(
  session: Pick<Session, "state" | "email">,
  permissions: Readonly<Ref<unknown>>,
  loadUsers: (
    q: string,
    limit: number,
    after?: number,
  ) => Promise<ApiResult<Directory>>,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
) {
  const rows = ref<DirectoryUser[]>([]);
  const status = ref<Status>("idle");
  const statusFilter = ref<"" | "enabled" | "disabled">("");
  const roleFilter = ref<"" | DirectoryUser["roles"][number]>("");
  const visibleRows = computed(() =>
    rows.value.filter(
      (user) =>
        (!statusFilter.value ||
          user.enabled === (statusFilter.value === "enabled")) &&
        (!roleFilter.value || user.roles.includes(roleFilter.value)),
    ),
  );
  const resultSummary = computed(() => {
    const total = visibleRows.value.length;
    const enabled = visibleRows.value.filter((user) => user.enabled).length;
    return { total, enabled, disabled: total - enabled };
  });
  const selectedAccountId = ref<number | null>(null);
  watch(
    visibleRows,
    (visible) => {
      if (!visible.some((user) => user.accountId === selectedAccountId.value)) {
        selectedAccountId.value = null;
      }
    },
    { flush: "sync" },
  );

  function toggleAccount(accountId: number): void {
    if (
      !allowed.value ||
      status.value !== "ready" ||
      !visibleRows.value.some((user) => user.accountId === accountId)
    )
      return;
    selectedAccountId.value =
      selectedAccountId.value === accountId ? null : accountId;
  }

  const truncated = ref(false);
  const loading = computed(() => status.value === "loading");
  const allowed = computed(
    () =>
      session.state.value === "signedIn" &&
      !!session.email.value &&
      !offline.value &&
      canReadAdminUsers(permissions.value),
  );
  let generation = 0;
  const cursors = ref<(number | undefined)[]>([undefined]);
  const activeQuery = ref<string | null>(null);
  const pageNumber = computed(() => cursors.value.length);
  const isOwner = computed(
    () =>
      allowed.value &&
      (permissions.value as { roles: string[] }).roles.includes("OWNER"),
  );
  const hasNext = computed(
    () =>
      isOwner.value &&
      status.value === "ready" &&
      truncated.value &&
      rows.value.length > 0,
  );
  const hasPrevious = computed(
    () => isOwner.value && pageNumber.value > 1 && !loading.value,
  );

  function invalidate(): void {
    generation++;
    cursors.value = [undefined];
    activeQuery.value = null;
    selectedAccountId.value = null;
    rows.value = [];
    statusFilter.value = roleFilter.value = "";
    truncated.value = false;
    status.value = "idle";
  }

  watch(
    [session.state, session.email, permissions, revision, offline],
    invalidate,
    { flush: "sync" },
  );

  async function load(
    query: string | null,
    after?: number,
    reset = true,
  ): Promise<void> {
    if (reset) {
      invalidate();
      activeQuery.value = query;
    } else {
      generation++;
      selectedAccountId.value = null;
      rows.value = [];
      truncated.value = false;
      status.value = "idle";
    }
    if (!allowed.value) return;
    if (query === null) {
      if (!(permissions.value as { roles: string[] }).roles.includes("OWNER"))
        return;
    } else if (!validUserQuery(query)) return;
    const current = generation;
    status.value = "loading";
    try {
      const q = query?.trim() ?? "";
      const limit = query === null ? 10 : LIMIT;
      const result =
        after === undefined
          ? await loadUsers(q, limit)
          : await loadUsers(q, limit, after);
      if (current !== generation || !allowed.value) return;
      if (!result.ok || !isDirectory(result.data)) {
        status.value = "unavailable";
        return;
      }
      if (
        after !== undefined &&
        result.data.users.some((user) => user.accountId <= after)
      ) {
        status.value = "unavailable";
        return;
      }
      // Never retain unexpected data or write directory contents to local storage.
      rows.value = result.data.users.map(
        ({ accountId, email, enabled, roles }) => ({
          accountId,
          email,
          enabled,
          roles: [...roles],
        }),
      );
      truncated.value = result.data.truncated;
      status.value = "ready";
    } catch {
      if (current === generation) status.value = "unavailable";
    }
  }

  async function nextPage(): Promise<void> {
    if (!hasNext.value) return;
    const cursor = rows.value.at(-1)?.accountId;
    if (cursor === undefined) return;
    cursors.value = [...cursors.value, cursor];
    await load(activeQuery.value, cursor, false);
  }
  async function previousPage(): Promise<void> {
    if (!hasPrevious.value) return;
    cursors.value = cursors.value.slice(0, -1);
    await load(activeQuery.value, cursors.value.at(-1), false);
  }
  async function refreshPage(): Promise<void> {
    await load(activeQuery.value, cursors.value.at(-1), false);
  }
  return {
    allowed,
    rows: readonly(rows),
    visibleRows,
    resultSummary,
    selectedAccountId: readonly(selectedAccountId),
    toggleAccount,
    statusFilter,
    roleFilter,
    status: readonly(status),
    truncated: readonly(truncated),
    loading,
    pageNumber,
    hasNext,
    hasPrevious,
    nextPage,
    previousPage,
    refreshPage,
    search: (query: string) => load(query),
    browse: () => load(null),
    invalidate,
  };
}
