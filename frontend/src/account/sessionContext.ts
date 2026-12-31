import {
  effectScope,
  onMounted,
  onScopeDispose,
  readonly,
  ref,
  watch,
  type Ref,
} from "vue";
import { request } from "../api/client";
import {
  featureContextRevision,
  listenForFeatureChanges,
} from "../api/readCache";
import { writesBlocked } from "../offline/offlineStatus";
import {
  sessionRevision,
  useSession,
  validAccountId,
  type Session,
} from "./useSession";

export const FEATURE_TTL_MS = 5 * 60 * 1000;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function booleanMap(value: unknown): boolean {
  return (
    object(value) &&
    Object.values(value).every((flag) => typeof flag === "boolean")
  );
}

/** Presentation metadata only. Every actual action is authorized by the server. */
export function createSessionContext(
  session: Pick<Session, "state" | "email" | "accountId">,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
  changes: Readonly<Ref<number>>,
  load: () => Promise<unknown>,
  verify: () => Promise<unknown>,
  now = Date.now,
) {
  const exposure = ref<Record<string, unknown> | null>(null);
  let generation = 0;
  let expires = 0;
  let pending: Promise<void> | null = null;
  let disposed = false;
  const eligible = () =>
    !disposed &&
    session.state.value === "signedIn" &&
    !!session.email.value &&
    validAccountId(session.accountId.value) &&
    !offline.value;

  function invalidate(): void {
    generation++;
    exposure.value = null;
    expires = 0;
    pending = null;
  }

  function refresh(): Promise<void> {
    if (!eligible()) return Promise.resolve();
    if (exposure.value !== null && now() < expires) return Promise.resolve();
    if (pending) return pending;
    const run = generation;
    const accountId = session.accountId.value;
    const email = session.email.value;
    const current = () => generation === run && eligible();
    const promise = (async () => {
      try {
        const value = await load();
        if (!current()) return;
        if (
          !object(value) ||
          typeof value.developerPreview !== "boolean" ||
          (Object.hasOwn(value, "experienceFlags") &&
            !booleanMap(value.experienceFlags)) ||
          (Object.hasOwn(value, "recipeIntegration") &&
            !booleanMap(value.recipeIntegration)) ||
          (Object.hasOwn(value, "preferenceWizard") &&
            typeof value.preferenceWizard !== "boolean")
        ) {
          invalidate();
          return;
        }
        // New server responses bind the hints to the account in the same authenticated request.
        // Old servers still require the separate legacy proof before sharing a snapshot.
        const bound = Object.hasOwn(value, "accountId");
        if (
          (bound &&
            (!validAccountId(value.accountId) ||
              value.accountId !== accountId)) ||
          (!bound && !(await legacyProof()))
        ) {
          if (current()) invalidate();
          return;
        }
        if (!current()) return;
        exposure.value = value;
        expires = now() + FEATURE_TTL_MS;
      } catch {
        if (current()) invalidate();
      }
    })();
    async function legacyProof(): Promise<boolean> {
      const proof = await verify();
      return (
        current() &&
        object(proof) &&
        proof.accountId === accountId &&
        proof.email === email
      );
    }
    pending = promise;
    void promise.finally(() => {
      if (pending === promise) pending = null;
    });
    return promise;
  }

  watch(
    [
      session.state,
      session.email,
      session.accountId,
      revision,
      offline,
      changes,
    ],
    invalidate,
    { flush: "sync" },
  );
  onScopeDispose(() => {
    disposed = true;
    invalidate();
  });
  return { exposure: readonly(exposure), refresh, invalidate };
}

// One scope per app instance instead of a separate snapshot per mounted page.
let context: ReturnType<typeof createSessionContext> | null = null;
let mountedConsumers = 0;
export function useSessionContext() {
  if (!context) {
    const scope = effectScope(true);
    context = scope.run(() => {
      const session = useSession();
      const shared = createSessionContext(
        session,
        sessionRevision,
        writesBlocked,
        featureContextRevision,
        async () => {
          const result = await request("get", "/auth/features");
          return result.ok ? result.data : null;
        },
        async () => {
          const result = await request("get", "/session");
          return result.ok ? result.data : null;
        },
      );
      listenForFeatureChanges();
      watch(
        [
          session.state,
          session.email,
          session.accountId,
          sessionRevision,
          writesBlocked,
          featureContextRevision,
        ],
        () => {
          if (mountedConsumers > 0) void shared.refresh();
        },
      );
      return shared;
    })!;
  }
  const shared = context;
  let mounted = false;
  onMounted(() => {
    mounted = true;
    mountedConsumers++;
    void shared.refresh();
  });
  onScopeDispose(() => {
    if (mounted && --mountedConsumers === 0) shared.invalidate();
  });
  return shared;
}
