import { computed, onScopeDispose, ref, watch } from "vue";
import { request, type ApiResult } from "../api/client";
import { captureSessionScope } from "../account/sessionScope";
import {
  sessionRevision,
  useSession,
  validAccountId,
} from "../account/useSession";
import { writesBlocked } from "../offline/offlineStatus";
import { guestLinkUrl } from "./guestShopping";
import type { components } from "../api/schema";

/** The capability returned by issue is visible only in this component's live account scope. */
export function useShoppingGuestLink(
  listId: () => number,
  canShare: () => boolean,
  origin: () => string,
) {
  const account = useSession();
  const expiresAt = ref<string | null>(null);
  const url = ref("");
  const busy = ref(false);
  const failure = ref(false);
  const ready = computed(
    () =>
      account.state.value === "signedIn" &&
      validAccountId(account.accountId.value) &&
      !writesBlocked.value &&
      Number.isSafeInteger(listId()) &&
      listId() > 0,
  );
  const active = computed(
    () => expiresAt.value !== null && Date.parse(expiresAt.value) > Date.now(),
  );
  let generation = 0;
  let disposed = false;
  function clear(): void {
    generation++;
    expiresAt.value = null;
    url.value = "";
    busy.value = false;
    failure.value = false;
  }
  watch([listId, ready, account.accountId, sessionRevision], clear, {
    flush: "sync",
  });
  watch(
    canShare,
    (value) => {
      if (!value) {
        generation++;
        url.value = "";
        busy.value = false;
      }
    },
    { flush: "sync" },
  );
  onScopeDispose(() => {
    disposed = true;
    clear();
  });

  async function run<T>(
    perform: () => Promise<ApiResult<T>>,
    accept: (data: T) => void,
  ): Promise<void> {
    if (disposed || !ready.value || busy.value) return;
    const run = generation;
    const session = captureSessionScope();
    const current = () =>
      !disposed && ready.value && session() && generation === run;
    busy.value = true;
    failure.value = false;
    url.value = "";
    try {
      const result = await perform();
      if (!current()) return;
      if (!result.ok) failure.value = true;
      else accept(result.data);
    } catch {
      if (current()) failure.value = true;
    } finally {
      if (current()) busy.value = false;
    }
  }

  function applyStatus(
    data: components["schemas"]["ShoppingGuestStatus"],
  ): void {
    if (data.expiresAt !== null && !Number.isFinite(Date.parse(data.expiresAt)))
      throw new Error("Invalid link expiry");
    expiresAt.value = data.expiresAt;
  }

  return {
    expiresAt,
    url,
    busy,
    failure,
    active,
    ready,
    load: () =>
      run(
        () =>
          request("get", "/shopping-lists/{listId}/guest-link", {
            params: { listId: listId() },
          }),
        applyStatus,
      ),
    issue: (validForHours: 72 | 168 | 720 = 72) =>
      canShare()
        ? run(
            () =>
              request("post", "/shopping-lists/{listId}/guest-link", {
                params: { listId: listId() },
                ...(validForHours === 72 ? {} : { body: { validForHours } }),
              }),
            (data) => {
              if (!canShare()) return;
              applyStatus(data);
              url.value = guestLinkUrl(origin(), data.token);
            },
          )
        : Promise.resolve(),
    revoke: () =>
      run(
        () =>
          request("delete", "/shopping-lists/{listId}/guest-link", {
            params: { listId: listId() },
          }),
        () => {
          expiresAt.value = null;
        },
      ),
  };
}
