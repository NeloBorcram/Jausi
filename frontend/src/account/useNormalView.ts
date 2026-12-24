import { readonly, ref, watch, type Ref } from "vue";
import type { Session } from "./useSession";

type NormalViewStatus = {
  available: boolean;
  enabled: boolean;
  canEnter: boolean;
  canRestore: boolean;
};

/** Only an explicit, consistent server response can authorize a UI control. */
export function readNormalView(value: unknown): NormalViewStatus | null {
  if (typeof value !== "object" || value === null) return null;
  const { available, enabled, canEnter, canRestore } = value as Record<
    string,
    unknown
  >;
  if (
    typeof available !== "boolean" ||
    typeof enabled !== "boolean" ||
    typeof canEnter !== "boolean" ||
    typeof canRestore !== "boolean" ||
    (canEnter && (!available || enabled)) ||
    (canRestore && (!available || !enabled))
  )
    return null;
  return { available, enabled, canEnter, canRestore };
}

/** Session-local only: no offline cache, optimistic role restore or automatic retry. */
export function createNormalView(
  session: Pick<Session, "state" | "email">,
  load: () => Promise<unknown>,
  send: (enabled: boolean) => Promise<boolean>,
  invalidateAdmin: () => void,
  refreshAdmin: () => unknown,
  revision?: Readonly<Ref<number>>,
  offline?: Readonly<Ref<boolean>>,
) {
  const status = ref<NormalViewStatus | null>(null);
  const failed = ref(false);
  const working = ref(false);
  let generation = 0;

  function invalidate(): void {
    generation++;
    status.value = null;
    failed.value = false;
    working.value = false;
  }

  const onlineSession = () =>
    session.state.value === "signedIn" &&
    !!session.email.value &&
    offline?.value !== true;

  watch([session.state, session.email], invalidate, { flush: "sync" });
  if (revision) watch(revision, invalidate, { flush: "sync" });
  if (offline) watch(offline, invalidate, { flush: "sync" });

  async function refresh(): Promise<boolean> {
    if (working.value) return false;
    invalidate();
    if (!onlineSession()) return false;
    const run = generation;
    working.value = true;
    try {
      const reading = readNormalView(await load());
      if (run !== generation || !onlineSession()) return false;
      status.value = reading;
      return reading !== null;
    } catch {
      return false;
    } finally {
      if (run === generation) working.value = false;
    }
  }

  async function change(enabled: boolean): Promise<boolean> {
    const current = status.value;
    if (
      working.value ||
      !onlineSession() ||
      !current?.available ||
      !(enabled ? current.canEnter : current.canRestore)
    )
      return false;
    const run = ++generation;
    working.value = true;
    failed.value = false;
    invalidateAdmin();
    let confirmed = false;
    try {
      if (!(await send(enabled))) return false;
      if (run !== generation || !onlineSession()) return false;
      const reading = readNormalView(await load());
      if (run !== generation || !onlineSession()) return false;
      if (!reading?.available || reading.enabled !== enabled) return false;
      await refreshAdmin();
      if (run !== generation || !onlineSession()) return false;
      status.value = reading;
      confirmed = true;
      return true;
    } catch {
      return false;
    } finally {
      if (run === generation) {
        working.value = false;
        if (!confirmed) {
          status.value = null;
          failed.value = true;
        }
      }
    }
  }

  return {
    status: readonly(status),
    failed: readonly(failed),
    working: readonly(working),
    invalidate,
    refresh,
    change,
  };
}
