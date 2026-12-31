import { computed, onScopeDispose, readonly, ref, watch, type Ref } from "vue";
import {
  canManageExperienceTargets,
  parseBetaRoster,
  parseBetaUpdate,
  parseExperienceFlags,
  parseExperienceFlagList,
  parseTargetIds,
  sameTargetIds,
  type BetaRoster,
  type BetaNotificationOutcome,
  type ExperienceFlag,
  type ExperienceFlagKey,
} from "./experienceFlags";
import { isDirectoryUser } from "./useAdminUserDirectory";
import type { Session } from "./useSession";

type Status = "idle" | "loading" | "ready" | "saving" | "error";
type TargetUpdate = { revision: number; targetIds: number[] };
type Api = {
  loadFlags: () => Promise<unknown>;
  loadBeta: () => Promise<unknown>;
  saveBeta: (
    body: TargetUpdate & { sendNotification?: boolean },
  ) => Promise<unknown>;
  saveFlag: (
    key: ExperienceFlagKey,
    body: TargetUpdate & { audience: "SELECTED" },
  ) => Promise<unknown>;
};

/** Never infer access from local data or change an audience from this account-specific view. */
export function createAdminUserExperienceAccess(
  session: Pick<Session, "state" | "email">,
  permissions: Readonly<Ref<unknown>>,
  target: Readonly<Ref<unknown>>,
  api: Api,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
) {
  const account = computed(() =>
    isDirectoryUser(target.value) ? target.value : null,
  );
  const allowed = computed(
    () =>
      session.state.value === "signedIn" &&
      !!session.email.value &&
      !offline.value &&
      canManageExperienceTargets(permissions.value) &&
      account.value !== null,
  );
  const status = ref<Status>("idle");
  const beta = ref<BetaRoster | null>(null);
  const notificationOutcome = ref<BetaNotificationOutcome | null>(null);
  const flags = ref<ExperienceFlag[]>([]);
  const betaMember = computed(() =>
    allowed.value && beta.value && account.value
      ? beta.value.targetIds.includes(account.value.accountId)
      : null,
  );
  const selectedFlags = computed(() =>
    allowed.value && account.value
      ? flags.value
          .filter(
            (flag) =>
              flag.audience === "SELECTED" && flag.targetIds !== undefined,
          )
          .map((flag) => ({
            key: flag.key,
            member: flag.targetIds!.includes(account.value!.accountId),
          }))
      : [],
  );
  let generation = 0;
  let disposed = false;

  function clear(next: Status = "idle") {
    generation++;
    beta.value = null;
    notificationOutcome.value = null;
    flags.value = [];
    status.value = next;
  }
  watch(
    [session.state, session.email, permissions, target, revision, offline],
    () => clear(),
    { flush: "sync", deep: true },
  );
  onScopeDispose(() => {
    disposed = true;
    clear();
  });

  function current(run: number) {
    return !disposed && run === generation && allowed.value;
  }
  async function refresh() {
    if (
      disposed ||
      !allowed.value ||
      status.value === "loading" ||
      status.value === "saving"
    )
      return;
    clear("loading");
    const run = generation;
    try {
      const [rawFlags, rawBeta] = await Promise.all([
        api.loadFlags(),
        api.loadBeta(),
      ]);
      if (!current(run)) return;
      const verifiedFlags = parseExperienceFlagList(rawFlags);
      const verifiedBeta = parseBetaRoster(rawBeta);
      if (
        !verifiedFlags ||
        !verifiedBeta ||
        verifiedFlags.some(
          (flag) =>
            flag.audience === "SELECTED" && flag.targetIds === undefined,
        )
      ) {
        clear("error");
        return;
      }
      flags.value = verifiedFlags;
      beta.value = verifiedBeta;
      status.value = "ready";
    } catch {
      if (current(run)) clear("error");
    }
  }

  function updateTargets(
    prior: TargetUpdate,
    granted: boolean,
  ): number[] | null {
    if (
      disposed ||
      !allowed.value ||
      status.value !== "ready" ||
      !account.value ||
      (granted && !account.value.enabled) ||
      prior.revision >= Number.MAX_SAFE_INTEGER
    )
      return null;
    const id = account.value.accountId;
    if (prior.targetIds.includes(id) === granted) return null;
    const result = parseTargetIds(
      granted
        ? [...prior.targetIds, id]
        : prior.targetIds.filter((targetId) => targetId !== id),
    );
    return result;
  }

  function canSetBeta(granted: boolean): boolean {
    return beta.value !== null && updateTargets(beta.value, granted) !== null;
  }

  function canSetSelected(key: ExperienceFlagKey, granted: boolean): boolean {
    const prior = flags.value.find(
      (flag) => flag.key === key && flag.audience === "SELECTED",
    );
    return (
      !!prior?.targetIds &&
      updateTargets(
        { revision: prior.revision, targetIds: prior.targetIds },
        granted,
      ) !== null
    );
  }

  async function setBeta(
    granted: boolean,
    sendNotification = false,
  ): Promise<boolean> {
    const prior = beta.value;
    if (!prior) return false;
    const targetIds = updateTargets(prior, granted);
    if (!targetIds) return false;
    const run = ++generation;
    status.value = "saving";
    notificationOutcome.value = null;
    const notify = granted && sendNotification;
    try {
      const confirmed = parseBetaUpdate(
        await api.saveBeta({
          revision: prior.revision,
          targetIds,
          ...(notify ? { sendNotification: true } : {}),
        }),
        notify ? 1 : 0,
      );
      const verified = confirmed?.roster;
      if (!current(run)) return false;
      if (
        !confirmed ||
        !verified ||
        verified.revision !== prior.revision + 1 ||
        !sameTargetIds(verified.targetIds, targetIds)
      ) {
        clear("error");
        return false;
      }
      beta.value = verified;
      notificationOutcome.value = confirmed.outcome;
      status.value = "ready";
      return true;
    } catch {
      if (current(run)) clear("error");
      return false;
    }
  }

  async function setSelected(
    key: ExperienceFlagKey,
    granted: boolean,
  ): Promise<boolean> {
    const prior = flags.value.find(
      (flag) => flag.key === key && flag.audience === "SELECTED",
    );
    if (!prior?.targetIds) return false;
    const targetIds = updateTargets(
      { revision: prior.revision, targetIds: prior.targetIds },
      granted,
    );
    if (!targetIds) return false;
    const run = ++generation;
    status.value = "saving";
    try {
      const verified = parseExperienceFlags([
        await api.saveFlag(key, {
          audience: "SELECTED",
          revision: prior.revision,
          targetIds,
        }),
      ])?.[0];
      if (!current(run)) return false;
      if (
        !verified ||
        verified.key !== key ||
        verified.audience !== "SELECTED" ||
        verified.revision !== prior.revision + 1 ||
        !verified.targetIds ||
        !sameTargetIds(verified.targetIds, targetIds)
      ) {
        clear("error");
        return false;
      }
      flags.value = flags.value.map((flag) =>
        flag.key === key ? verified : flag,
      );
      status.value = "ready";
      return true;
    } catch {
      if (current(run)) clear("error");
      return false;
    }
  }
  return {
    allowed,
    status: readonly(status),
    betaMember,
    notificationOutcome: readonly(notificationOutcome),
    selectedFlags,
    refresh,
    canSetBeta,
    canSetSelected,
    setBeta,
    setSelected,
    invalidate: () => clear(),
  };
}
