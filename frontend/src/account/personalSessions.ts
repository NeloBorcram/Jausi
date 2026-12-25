import { computed, readonly, ref, watch, type Ref } from "vue";
import type { ResponseData } from "../api/client";
import type { Session } from "./useSession";

type Overview = ResponseData<"/account/sessions", "get">;
type Summary = Overview["sessions"][number];
type Status = "idle" | "loading" | "ready" | "unavailable";

function readOverview(value: unknown): Overview | null {
  if (typeof value !== "object" || value === null) return null;
  const { sessions, truncated, canRevokeOthers } = value as Record<
    string,
    unknown
  >;
  if (
    !Array.isArray(sessions) ||
    sessions.length > 25 ||
    typeof truncated !== "boolean"
  )
    return null;
  const rows: Summary[] = [];
  let current = false;
  for (const row of sessions) {
    if (
      typeof row !== "object" ||
      row === null ||
      typeof row.current !== "boolean" ||
      typeof row.lastActiveAt !== "string" ||
      !Number.isFinite(Date.parse(row.lastActiveAt)) ||
      (row.current && current)
    )
      return null;
    current ||= row.current;
    rows.push({ current: row.current, lastActiveAt: row.lastActiveAt });
  }
  return {
    sessions: rows,
    truncated,
    canRevokeOthers: canRevokeOthers === true,
  };
}

export function createPersonalSessions(
  session: Pick<Session, "state" | "email">,
  load: () => Promise<unknown>,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
) {
  const rows = ref<Summary[]>([]);
  const status = ref<Status>("idle");
  const truncated = ref(false);
  const canRevokeOthers = ref(false);
  const allowed = computed(
    () =>
      session.state.value === "signedIn" &&
      !!session.email.value &&
      !offline.value,
  );
  let generation = 0;

  function invalidate(): void {
    generation++;
    rows.value = [];
    status.value = "idle";
    truncated.value = false;
    canRevokeOthers.value = false;
  }

  watch([session.state, session.email, revision, offline], invalidate, {
    flush: "sync",
  });

  async function refresh(): Promise<void> {
    invalidate();
    if (!allowed.value) return;
    const run = generation;
    status.value = "loading";
    try {
      const overview = readOverview(await load());
      if (run !== generation || !allowed.value) return;
      if (!overview) {
        status.value = "unavailable";
        return;
      }
      rows.value = overview.sessions;
      truncated.value = overview.truncated;
      canRevokeOthers.value = overview.canRevokeOthers === true;
      status.value = "ready";
    } catch {
      if (run === generation) status.value = "unavailable";
    }
  }

  return {
    allowed,
    status: readonly(status),
    rows: readonly(rows),
    truncated: readonly(truncated),
    canRevokeOthers: readonly(canRevokeOthers),
    refresh,
    invalidate,
  };
}
