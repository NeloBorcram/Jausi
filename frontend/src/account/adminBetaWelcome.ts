import { computed, onScopeDispose, readonly, ref, watch, type Ref } from "vue";
import type { components } from "../api/schema";

type WelcomeStatus = components["schemas"]["BetaWelcomeStatus"];
type WelcomeRequest = { requestId: string; confirmDuplicate: boolean };
type Api = {
  status: (target: number) => Promise<unknown>;
  send: (target: number, body: WelcomeRequest) => Promise<unknown>;
};

function dateTime(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function parseWelcomeStatus(raw: unknown): WelcomeStatus | null {
  if (
    !raw ||
    typeof raw !== "object" ||
    !("member" in raw) ||
    !("relayConfigured" in raw) ||
    !("canSend" in raw) ||
    !("requiresConfirmation" in raw) ||
    !("retryAfter" in raw) ||
    !("lastAttempt" in raw) ||
    typeof raw.member !== "boolean" ||
    typeof raw.relayConfigured !== "boolean" ||
    typeof raw.canSend !== "boolean" ||
    typeof raw.requiresConfirmation !== "boolean" ||
    (raw.retryAfter !== null && !dateTime(raw.retryAfter)) ||
    (raw.canSend &&
      (!raw.member || !raw.relayConfigured || raw.retryAfter !== null))
  )
    return null;
  let attempt: WelcomeStatus["lastAttempt"] = null;
  if (raw.lastAttempt !== null) {
    const value = raw.lastAttempt;
    if (
      !raw.member ||
      !value ||
      typeof value !== "object" ||
      !("outcome" in value) ||
      !("attemptedAt" in value) ||
      !dateTime(value.attemptedAt) ||
      (value.outcome !== "ATTEMPTING" &&
        value.outcome !== "ACCEPTED" &&
        value.outcome !== "SKIPPED" &&
        value.outcome !== "UNCONFIRMED")
    )
      return null;
    if (value.outcome !== "SKIPPED" && !raw.requiresConfirmation) return null;
    attempt = { outcome: value.outcome, attemptedAt: value.attemptedAt };
  }
  return {
    member: raw.member,
    relayConfigured: raw.relayConfigured,
    canSend: raw.canSend,
    requiresConfirmation: raw.requiresConfirmation,
    retryAfter: raw.retryAfter,
    lastAttempt: attempt,
  };
}

/** A local status is never an authority. Invalidate synchronously on account/session
 * changes, and never retry a potentially accepted submission automatically. */
export function createAdminBetaWelcome(
  target: Readonly<Ref<number>>,
  allowed: Readonly<Ref<boolean>>,
  enabled: Readonly<Ref<boolean>>,
  revision: Readonly<Ref<number>>,
  api: Api,
  requestId = () => globalThis.crypto.randomUUID(),
) {
  const snapshot = ref<WelcomeStatus | null>(null);
  const phase = ref<
    "idle" | "loading" | "ready" | "sending" | "error" | "unconfirmed"
  >("idle");
  const confirmDuplicate = ref(false);
  let generation = 0;
  let disposed = false;

  function clear() {
    generation++;
    snapshot.value = null;
    confirmDuplicate.value = false;
    phase.value = "idle";
  }
  watch([target, allowed, enabled, revision], clear, { flush: "sync" });
  onScopeDispose(() => {
    disposed = true;
    clear();
  });
  const current = (run: number) =>
    !disposed && allowed.value && run === generation;
  const busy = computed(
    () => phase.value === "loading" || phase.value === "sending",
  );
  const canSend = computed(
    () =>
      !disposed &&
      allowed.value &&
      enabled.value &&
      phase.value === "ready" &&
      snapshot.value?.canSend === true &&
      (!snapshot.value.requiresConfirmation || confirmDuplicate.value),
  );

  async function refresh() {
    if (disposed || !allowed.value || busy.value) return;
    clear();
    const run = generation;
    phase.value = "loading";
    try {
      const result = parseWelcomeStatus(await api.status(target.value));
      if (!current(run)) return;
      snapshot.value = result;
      phase.value = result ? "ready" : "error";
    } catch {
      if (current(run)) phase.value = "error";
    }
  }

  async function send() {
    if (!canSend.value) return;
    const run = ++generation;
    phase.value = "sending";
    const confirmation = confirmDuplicate.value;
    confirmDuplicate.value = false;
    try {
      const result = parseWelcomeStatus(
        await api.send(target.value, {
          requestId: requestId(),
          confirmDuplicate: confirmation,
        }),
      );
      if (!current(run)) return;
      snapshot.value = result;
      phase.value = result ? "ready" : "unconfirmed";
    } catch {
      if (current(run)) {
        snapshot.value = null;
        phase.value = "unconfirmed";
      }
    }
  }

  return {
    snapshot: readonly(snapshot),
    phase: readonly(phase),
    confirmDuplicate,
    busy,
    canSend,
    refresh,
    send,
  };
}
