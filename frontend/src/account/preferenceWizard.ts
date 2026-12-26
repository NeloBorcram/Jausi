import { computed, onScopeDispose, ref, watch, type Ref } from "vue";
import { validAccountId, type Session } from "./useSession";

/** In-memory dismissal for this tab's current authenticated session, never persisted. */
export const dismissedWizardRevision = ref<number | null>(null);

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A read-only exposure hint: never a permission, offline cache or preference write. */
export function createPreferenceWizard(
  session: Pick<Session, "state" | "email" | "accountId">,
  loadExposure: () => Promise<unknown>,
  verifySession: () => Promise<unknown>,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
  dismissedRevision: Ref<number | null>,
) {
  const exposed = ref(false);
  const eligible = computed(
    () =>
      session.state.value === "signedIn" &&
      !!session.email.value &&
      validAccountId(session.accountId.value) &&
      !offline.value &&
      dismissedRevision.value !== revision.value,
  );
  const visible = computed(() => eligible.value && exposed.value);
  let generation = 0;

  function invalidate(): void {
    generation++;
    exposed.value = false;
  }

  async function refresh(): Promise<void> {
    invalidate();
    if (!eligible.value) return;
    const run = generation;
    const accountId = session.accountId.value;
    const email = session.email.value;
    const current = () => run === generation && eligible.value;
    try {
      const hint = await loadExposure();
      if (
        !current() ||
        !object(hint) ||
        typeof hint.developerPreview !== "boolean" ||
        hint.preferenceWizard !== true
      )
        return;
      const verified = await verifySession();
      if (
        current() &&
        object(verified) &&
        verified.accountId === accountId &&
        verified.email === email
      )
        exposed.value = true;
    } catch {
      // Feature exposure stays hidden on unavailable or malformed responses.
    }
  }

  function dismiss(): void {
    dismissedRevision.value = revision.value;
    invalidate();
  }

  watch(
    [session.state, session.email, session.accountId, revision, offline],
    invalidate,
    { flush: "sync" },
  );
  onScopeDispose(invalidate);
  return { visible, refresh, dismiss };
}
