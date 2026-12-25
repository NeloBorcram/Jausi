import { readonly, ref, watch, type Ref } from "vue";
type Administrative = {
  operationId: string;
  actorId: number;
  targetId: number;
  action: string;
  role: string | null;
  occurredAt: string;
};
type Deletion = { operationId: string; targetId: number; requestedAt: string };
type DeletionEvent = {
  operationId: string;
  actorId: number;
  phase: string;
  occurredAt: string;
};
type Snapshot = {
  administrative: Administrative[];
  deletions: Deletion[];
  deletionEvents: DeletionEvent[];
  canRetryDeletion: boolean;
};
const uuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const positive = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0;
const date = (v: unknown) =>
  typeof v === "string" && Number.isFinite(Date.parse(v));
function parse(value: unknown): Snapshot | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.canRetryDeletion !== "boolean" ||
    !Array.isArray(row.administrative) ||
    row.administrative.length > 1 ||
    !Array.isArray(row.deletions) ||
    row.deletions.length > 1 ||
    !Array.isArray(row.deletionEvents) ||
    row.deletionEvents.length > 100
  )
    return null;
  if (
    !row.administrative.every(
      (v) =>
        v &&
        uuid(v.operationId) &&
        positive(v.actorId) &&
        positive(v.targetId) &&
        [
          "SUSPEND",
          "RESUME",
          "GRANT_ROLE",
          "REVOKE_ROLE",
          "SEND_VERIFICATION_EMAIL",
          "SEND_PASSWORD_RESET",
        ].includes(v.action) &&
        date(v.occurredAt),
    )
  )
    return null;
  if (
    !row.deletions.every(
      (v) =>
        v && uuid(v.operationId) && positive(v.targetId) && date(v.requestedAt),
    )
  )
    return null;
  if (
    !row.deletionEvents.every(
      (v) =>
        v &&
        uuid(v.operationId) &&
        positive(v.actorId) &&
        ["REQUESTED", "RETRY", "COMPLETE"].includes(v.phase) &&
        date(v.occurredAt),
    )
  )
    return null;
  return value as Snapshot;
}
export function createAdminOperations(
  read: () => Promise<unknown>,
  submit: (id: string) => Promise<unknown>,
  revision: Readonly<Ref<number>>,
) {
  const snapshot = ref<Snapshot | null>(null),
    status = ref("idle");
  let generation = 0;
  function invalidate() {
    generation++;
    snapshot.value = null;
    status.value = "idle";
  }
  watch(revision, invalidate, { flush: "sync" });
  async function load() {
    invalidate();
    const run = generation;
    status.value = "loading";
    try {
      const data = parse(await read());
      if (run !== generation) return;
      snapshot.value = data;
      status.value = data ? "ready" : "unavailable";
    } catch {
      if (run === generation) status.value = "unavailable";
    }
  }
  async function retry(id: string, confirmed: boolean) {
    if (
      status.value !== "ready" ||
      !confirmed ||
      !snapshot.value?.canRetryDeletion ||
      !snapshot.value.deletions.some((d) => d.operationId === id)
    )
      return;
    const run = generation;
    snapshot.value = null;
    status.value = "saving";
    try {
      const data = await submit(id);
      if (run !== generation) return;
      status.value =
        data &&
        typeof data === "object" &&
        (data as { outcome?: unknown }).outcome === "COMPLETE"
          ? "complete"
          : "pending";
    } catch {
      if (run === generation) status.value = "pending";
    }
  }
  return {
    snapshot: readonly(snapshot),
    status: readonly(status),
    load,
    retry,
    invalidate,
  };
}
