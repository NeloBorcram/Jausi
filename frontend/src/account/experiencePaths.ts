import { computed, onMounted, onScopeDispose, ref, watch, type Ref } from "vue";
import { request } from "../api/client";
import { writesBlocked } from "../offline/offlineStatus";
import {
  sessionRevision,
  useSession,
  validAccountId,
  type Session,
} from "./useSession";

const PATHS = [
  "starter-catalog",
  "starter-variants",
  "starter-pantry-matching",
  "pantry-quick-start",
  "shopping-list",
  "shopping-guest",
  "household",
  "recipe-import",
  "recipe-external",
  "recipe-editorial",
  "recipe-editor",
  "recipe-publisher",
] as const;
export type ExperiencePath = (typeof PATHS)[number];
export type ExperiencePathHints = Partial<Record<ExperiencePath, boolean>>;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A valid legacy envelope deliberately means the original UI. Malformed results
 * must not replace a confirmed decision. Unknown future path keys are ignored. */
export function parseExperiencePathHints(
  value: unknown,
): ExperiencePathHints | null {
  if (!object(value) || typeof value.developerPreview !== "boolean")
    return null;
  const flags = Object.hasOwn(value, "experienceFlags")
    ? value.experienceFlags
    : {};
  const integration = Object.hasOwn(value, "recipeIntegration")
    ? value.recipeIntegration
    : {};
  if (!object(flags) || !object(integration)) return null;
  const hints: ExperiencePathHints = {};
  for (const key of PATHS) {
    const source = key.startsWith("recipe-") ? integration : flags;
    if (!Object.hasOwn(source, key)) continue;
    if (typeof source[key] !== "boolean") return null;
    hints[key] = source[key];
  }
  return hints;
}

/** Presentation hints for existing non-sensitive paths only. No authorization,
 * mutation, offline persistence or inference from a user's role. */
export function createExperiencePathHints(
  session: Pick<Session, "state" | "email" | "accountId">,
  loadExposure: () => Promise<unknown>,
  verifySession: () => Promise<unknown>,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
) {
  const confirmed = ref<ExperiencePathHints>({});
  const eligible = computed(
    () =>
      session.state.value === "signedIn" &&
      !!session.email.value &&
      validAccountId(session.accountId.value) &&
      !offline.value,
  );
  let generation = 0;
  let disposed = false;

  function invalidate(): void {
    generation++;
    confirmed.value = {};
  }

  function visible(key: ExperiencePath): boolean {
    return key === "shopping-list" ||
      key === "shopping-guest" ||
      key === "household" ||
      key.startsWith("recipe-")
      ? confirmed.value[key] === true
      : confirmed.value[key] !== false;
  }

  async function refresh(): Promise<void> {
    if (disposed || !eligible.value) return;
    const run = ++generation;
    const email = session.email.value;
    const accountId = session.accountId.value;
    const current = () => !disposed && run === generation && eligible.value;
    try {
      const hints = parseExperiencePathHints(await loadExposure());
      if (!current() || hints === null) return;
      // A server without runtime controls needs no extra request. A confirmed
      // decision may only be replaced (including by an empty map) for this account.
      if (Object.keys(hints).length || Object.keys(confirmed.value).length) {
        const proof = await verifySession();
        if (
          !current() ||
          !object(proof) ||
          typeof proof.email !== "string" ||
          !validAccountId(proof.accountId)
        )
          return;
        if (proof.email !== email || proof.accountId !== accountId) {
          invalidate();
          return;
        }
      }
      if (current()) confirmed.value = hints;
    } catch {
      // Keep the last confirmed decisions only within this same live context.
      // Account, revision and connection changes invalidate synchronously below.
    }
  }

  watch(
    [session.state, session.email, session.accountId, revision, offline],
    invalidate,
    { flush: "sync" },
  );
  onScopeDispose(() => {
    disposed = true;
    invalidate();
  });
  return { visible, refresh, invalidate };
}

/** Page-scoped live reads only; no request is started during SSR or while offline. */
export function useExperiencePathHints() {
  const session = useSession();
  const hints = createExperiencePathHints(
    session,
    async () => {
      const result = await request("get", "/auth/features");
      return result.ok ? result.data : null;
    },
    async () => {
      const result = await request("get", "/session");
      return result.ok ? result.data : null;
    },
    sessionRevision,
    writesBlocked,
  );
  onMounted(() => void hints.refresh());
  watch(
    [
      session.state,
      session.email,
      session.accountId,
      sessionRevision,
      writesBlocked,
    ],
    () => void hints.refresh(),
  );
  return hints;
}
