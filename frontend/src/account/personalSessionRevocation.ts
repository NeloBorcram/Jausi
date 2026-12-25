import { computed, readonly, ref, watch, type Ref } from "vue";
import type { Session } from "./useSession";

type Status = "idle" | "confirming" | "submitting" | "success" | "unavailable";

/** A bounded app-session deletion, never a promise to log out identity-provider devices. */
export function createPersonalSessionRevocation(
  session: Pick<Session, "state" | "email">,
  revoke: () => Promise<unknown>,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
  available: Readonly<Ref<boolean>>,
) {
  const status = ref<Status>("idle");
  const revokedCount = ref<number | null>(null);
  const allowed = computed(
    () =>
      session.state.value === "signedIn" &&
      !!session.email.value &&
      !offline.value &&
      available.value === true,
  );
  let generation = 0;

  function invalidate(): void {
    generation++;
    status.value = "idle";
    revokedCount.value = null;
  }
  watch(
    [session.state, session.email, revision, offline, available],
    invalidate,
    { flush: "sync" },
  );

  function requestConfirmation(): void {
    if (!allowed.value || status.value === "submitting") return;
    revokedCount.value = null;
    status.value = "confirming";
  }
  function cancel(): void {
    if (status.value === "confirming") invalidate();
  }
  async function confirm(): Promise<void> {
    if (!allowed.value || status.value !== "confirming") return;
    const run = generation;
    status.value = "submitting";
    try {
      const payload = await revoke();
      if (run !== generation || !allowed.value) return;
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("revokedCount" in payload) ||
        !Number.isInteger(payload.revokedCount) ||
        typeof payload.revokedCount !== "number" ||
        payload.revokedCount < 0 ||
        payload.revokedCount > 100
      ) {
        status.value = "unavailable";
        return;
      }
      revokedCount.value = payload.revokedCount;
      status.value = "success";
    } catch {
      if (run === generation && allowed.value) status.value = "unavailable";
    }
  }
  return {
    allowed,
    status: readonly(status),
    revokedCount: readonly(revokedCount),
    requestConfirmation,
    cancel,
    confirm,
    invalidate,
  };
}
