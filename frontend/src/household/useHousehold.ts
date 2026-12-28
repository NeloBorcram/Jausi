import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import { captureSessionScope } from "../account/sessionScope";
import { sessionRevision, useSession } from "../account/useSession";
import { request, type ApiResult } from "../api/client";
import type { components } from "../api/schema";
import { writesBlocked } from "../offline/offlineStatus";

type Household = components["schemas"]["Household"];
type State = components["schemas"]["HouseholdState"];

/** Live only: membership is account-scoped and the household never enters offline storage. */
export function useHousehold(enabled: () => boolean) {
  const session = useSession();
  const household = ref<Household | null>(null);
  const loaded = ref(false);
  const busy = ref(false);
  const failure = ref(false);
  const inviteCode = ref("");
  const available = computed(
    () =>
      enabled() && session.state.value === "signedIn" && !writesBlocked.value,
  );
  let generation = 0;
  let disposed = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  function clear() {
    generation++;
    household.value = null;
    loaded.value = false;
    busy.value = false;
    failure.value = false;
    inviteCode.value = "";
  }
  watch(
    [available, sessionRevision, session.accountId],
    () => {
      clear();
      if (available.value) void refresh();
    },
    { flush: "sync" },
  );
  onMounted(() => {
    if (available.value) void refresh();
    timer = setInterval(() => {
      if (available.value && document.visibilityState === "visible")
        void refresh();
    }, 8000);
  });
  onScopeDispose(() => {
    disposed = true;
    clearInterval(timer);
    clear();
  });
  function apply(state: State) {
    if (
      !state.household?.invitationExpiresAt ||
      state.household.id !== household.value?.id ||
      Date.parse(state.household.invitationExpiresAt) !==
        Date.parse(household.value?.invitationExpiresAt ?? "")
    )
      inviteCode.value = "";
    household.value = state.household;
    loaded.value = true;
  }
  async function run<T>(
    perform: () => Promise<ApiResult<T>>,
    accept: (data: T) => void,
    reloadOnFailure = false,
  ): Promise<boolean> {
    if (!available.value || busy.value || disposed) return false;
    const runGeneration = generation;
    const scope = captureSessionScope();
    const current = () =>
      !disposed && available.value && scope() && runGeneration === generation;
    busy.value = true;
    failure.value = false;
    try {
      const result = await perform();
      if (!current()) return false;
      if (!result.ok) {
        if (
          reloadOnFailure ||
          (result.kind === "error" && result.status === 404)
        ) {
          household.value = null;
          loaded.value = false;
          inviteCode.value = "";
        }
        failure.value = true;
        return false;
      }
      accept(result.data);
      return true;
    } catch {
      if (current()) {
        failure.value = true;
        if (reloadOnFailure) {
          household.value = null;
          loaded.value = false;
          inviteCode.value = "";
        }
      }
      return false;
    } finally {
      if (current()) busy.value = false;
    }
  }
  function refresh() {
    return run(() => request("get", "/household"), apply, true);
  }
  return {
    household,
    loaded,
    busy,
    failure,
    inviteCode,
    available,
    refresh,
    create: (name: string) =>
      run(() => request("post", "/household", { body: { name } }), apply),
    rename: (name: string) =>
      run(() => request("put", "/household", { body: { name } }), apply),
    leave: () => run(() => request("delete", "/household/membership"), apply),
    disband: () => run(() => request("delete", "/household"), apply),
    remove: (memberId: number) =>
      run(
        () =>
          request("delete", "/household/members/{memberId}", {
            params: { memberId },
          }),
        apply,
      ),
    accept: (code: string) =>
      run(
        () => request("post", "/household/accept", { body: { code } }),
        apply,
      ),
    invite: () => {
      inviteCode.value = "";
      return run(
        () => request("post", "/household/invitation"),
        (data) => {
          if (!household.value || household.value.role !== "OWNER") return;
          household.value = {
            ...household.value,
            invitationExpiresAt: data.expiresAt,
          };
          inviteCode.value = data.code;
        },
      );
    },
    revoke: () =>
      run(
        () => request("delete", "/household/invitation"),
        () => {
          inviteCode.value = "";
          if (household.value)
            household.value = { ...household.value, invitationExpiresAt: null };
        },
      ),
  };
}
