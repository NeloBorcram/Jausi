import { computed, onScopeDispose, ref, watch, type Ref } from "vue";
import { request, type ApiResult } from "../api/client";
import { captureSessionScope } from "../account/sessionScope";
import { sessionRevision, useSession } from "../account/useSession";
import type { components } from "../api/schema";
import { i18n } from "../i18n";
import { savePantry } from "../offline/offlineCache";
import { writesBlocked } from "../offline/offlineStatus";
import { toFailure, type Failure } from "../recipes/failure";
import { loadPantry } from "./loadPantry";

/** Pantry page logic (US-01 to US-03). */
export type PantryItem = components["schemas"]["PantryItem"];

export type PantryFailure = Failure;

/** A change that failed without a connection; its message stays until the next attempt. */
export type UnsentChange = {
  action: "add" | "delete" | "restore" | "change";
  ingredientId: number;
  /** The state the change should lead to; null when the item should be gone. */
  target: "present" | "usedUp" | null;
};

/** What the undo message is about: the item as it was before the change. */
export type UndoOffer = {
  kind: "removed" | "usedUp" | "back";
  item: PantryItem;
};

export type Pantry = {
  /**
   * Items in the order shown: alphabetical by name, as GET /pantry returns them. Used-up ones
   * are included and carry usedUp.
   */
  items: Ref<PantryItem[]>;
  /** true once the list has been loaded successfully at least once. */
  loaded: Ref<boolean>;
  /** true when the list is loaded and has no items (shows the empty-state hint). */
  isEmpty: Ref<boolean>;
  /** Set when the last request failed; null otherwise. */
  failure: Ref<PantryFailure | null>;
  /** Cleared by the next change, or by a reload showing that it did take effect. */
  unsent: Ref<UnsentChange | null>;
  /** Time of the local copy shown while offline; null when the data is live. */
  offlineSince: Ref<Date | null>;
  load: (warm?: boolean) => Promise<void>;
  /** true while a GET /pantry is running. */
  loading: Ref<boolean>;
  /** Repeats the failed load ("Erneut versuchen"). */
  retry: () => Promise<void>;
  /** PUT /pantry/{ingredientId}; idempotent. */
  add: (ingredient: { id: number; name: string }) => Promise<void>;
  /** DELETE /pantry/{ingredientId} without confirmation. */
  remove: (ingredientId: number) => Promise<void>;
  /** PUT /pantry/{ingredientId}/used-up: the item stays in the list, marked as used up. */
  useUp: (ingredientId: number) => Promise<void>;
  /** A used-up item is there again (PUT /pantry/{ingredientId}), e.g. after shopping. */
  putBack: (ingredientId: number) => Promise<void>;
  /** The last removal or tick while its undo window is open; null otherwise. */
  undoOffer: Ref<UndoOffer | null>;
  /**
   * Restores the item as it was before the change and closes the undo window. The item is the
   * one the user saw in the undo message when clicking; without it the current offer is used.
   */
  undo: (item?: PantryItem) => Promise<void>;
};

export type PantryOptions = {
  /** How long the undo window stays open after a removal; default 5000 ms. */
  undoTimeoutMs?: number;
};

function byName(a: PantryItem, b: PantryItem): number {
  return a.name.localeCompare(b.name, i18n.global.locale.value);
}

export function usePantry(options: PantryOptions = {}): Pantry {
  const items = ref<PantryItem[]>([]);
  const loaded = ref(false);
  const isEmpty = computed(() => loaded.value && items.value.length === 0);
  const failure = ref<PantryFailure | null>(null);
  const offlineSince = ref<Date | null>(null);

  function fail(result: Extract<ApiResult<unknown>, { ok: false }>): void {
    failure.value = toFailure(result);
  }

  const unsent = ref<UnsentChange | null>(null);

  function failChange(
    result: Extract<ApiResult<unknown>, { ok: false }>,
    change: UnsentChange,
  ): void {
    fail(result);
    if (result.kind === "offline") unsent.value = change;
  }

  /** A lost answer: the live list shows that the server did carry out the change. */
  function settleUnsent(): void {
    const change = unsent.value;
    if (change === null) return;
    const { ingredientId, target } = change;
    const item = items.value.find((i) => i.ingredientId === ingredientId);
    const state = item ? (item.usedUp ? "usedUp" : "present") : null;
    if (state !== target) return;
    unsent.value = null;
    if (undoOffer.value?.item.ingredientId === ingredientId) closeUndo();
  }

  /**
   * After a successful change the live list is the newest state; a list based on the copy is not,
   * and neither is a list that was never loaded (it holds only the changed item).
   */
  function keepCopy(): void {
    if (loaded.value && offlineSince.value === null) {
      savePantry(items.value, new Date());
    }
  }

  const loading = ref(false);
  let loadGeneration = 0;

  async function load(warm = false): Promise<void> {
    const current = captureSessionScope();
    const run = ++loadGeneration;
    loading.value = true;
    try {
      const result = await loadPantry(warm);
      if (!current() || run !== loadGeneration) return;
      if (result.failure) {
        failure.value = result.failure;
        return;
      }
      items.value = result.data;
      loaded.value = true;
      failure.value = null;
      offlineSince.value = result.savedAt;
      if (result.savedAt === null) settleUnsent();
    } finally {
      if (run === loadGeneration) loading.value = false;
    }
  }

  /** Changes run one after another, so a removal never overtakes an add that is still in flight. */
  let queue: Promise<unknown> = Promise.resolve();
  function inOrder<A extends unknown[]>(
    action: (...args: A) => Promise<void>,
  ): (...args: A) => Promise<void> {
    return (...args) => {
      const current = captureSessionScope();
      const run = queue.then(() => {
        if (current() && useSession().state.value !== "signedOut")
          return action(...args);
      });
      queue = run.catch(() => undefined);
      return run;
    };
  }

  /** Saves the item as present or used up; both requests answer with the item. */
  async function saveNow(
    ingredientId: number,
    target: "present" | "usedUp",
    action: "add" | "restore" | "change",
  ): Promise<void> {
    unsent.value = null;
    const current = captureSessionScope();
    if (writesBlocked.value || offlineSince.value !== null) {
      return failChange(
        { ok: false, kind: "offline" },
        { action, ingredientId, target },
      );
    }
    const path =
      target === "usedUp"
        ? "/pantry/{ingredientId}/used-up"
        : "/pantry/{ingredientId}";
    const result = await request("put", path, { params: { ingredientId } });
    if (!current()) return;
    if (!result.ok) {
      return failChange(result, { action, ingredientId, target });
    }
    const others = items.value.filter(
      (item) => item.ingredientId !== result.data.ingredientId,
    );
    items.value = [...others, result.data].sort(byName);
    failure.value = null;
    // The item has a new state, however it got there: the old offer no longer fits.
    if (undoOffer.value?.item.ingredientId === ingredientId) closeUndo();
    if (!loaded.value) {
      // The first load failed, so the list holds only this item: fetch the whole pantry now.
      const reloaded = await request("get", "/pantry");
      if (!current()) return;
      if (reloaded.ok) {
        items.value = reloaded.data;
        loaded.value = true;
        offlineSince.value = null;
        savePantry(reloaded.data, new Date());
      } else {
        // The item was added, but the list is still incomplete: say so instead of showing it as whole.
        fail(reloaded);
      }
      return;
    }
    keepCopy();
  }

  const undoTimeoutMs = options.undoTimeoutMs ?? 5000;
  const undoOffer = ref<UndoOffer | null>(null);
  let undoTimer: ReturnType<typeof setTimeout> | null = null;

  function stopUndoTimer(): void {
    if (undoTimer !== null) clearTimeout(undoTimer);
    undoTimer = null;
  }
  function startUndoTimer(): void {
    stopUndoTimer();
    undoTimer = setTimeout(closeUndo, undoTimeoutMs);
  }
  function closeUndo(): void {
    stopUndoTimer();
    undoOffer.value = null;
  }
  /** A new change replaces the offer and restarts the window. */
  function offerUndo(offer: UndoOffer): void {
    closeUndo();
    undoOffer.value = offer;
    startUndoTimer();
  }
  onScopeDispose(closeUndo);
  // The old component can stay mounted briefly after another tab signs out.
  watch(
    [sessionRevision, useSession().accountId],
    () => {
      loadGeneration++;
      items.value = [];
      loaded.value = false;
      loading.value = false;
      failure.value = null;
      offlineSince.value = null;
      unsent.value = null;
      closeUndo();
    },
    { flush: "sync" },
  );
  // Nobody can undo without a connection: the offer waits and then gets its full time again.
  watch(writesBlocked, (blocked) => {
    if (undoOffer.value === null) return;
    if (blocked) stopUndoTimer();
    else startUndoTimer();
  });

  /** Ticks an item off or on again; it stays in the list. */
  async function tickNow(
    ingredientId: number,
    target: "present" | "usedUp",
  ): Promise<void> {
    const current = captureSessionScope();
    const before = items.value.find(
      (item) => item.ingredientId === ingredientId,
    );
    await saveNow(ingredientId, target, "change");
    if (!current()) return;
    if (failure.value === null && before) {
      offerUndo({
        kind: target === "usedUp" ? "usedUp" : "back",
        item: before,
      });
    }
  }

  async function removeNow(ingredientId: number): Promise<void> {
    unsent.value = null;
    const current = captureSessionScope();
    if (writesBlocked.value || offlineSince.value !== null) {
      return failChange(
        { ok: false, kind: "offline" },
        { action: "delete", ingredientId, target: null },
      );
    }
    const removed = items.value.find(
      (item) => item.ingredientId === ingredientId,
    );
    const result = await request("delete", "/pantry/{ingredientId}", {
      params: { ingredientId },
    });
    if (!current()) return;
    if (!result.ok) {
      return failChange(result, {
        action: "delete",
        ingredientId,
        target: null,
      });
    }
    if (removed) offerUndo({ kind: "removed", item: removed });
    items.value = items.value.filter(
      (item) => item.ingredientId !== ingredientId,
    );
    failure.value = null;
    keepCopy();
  }

  /** Loading again is all a retry needs: GET /pantry is safe to repeat. */
  const retry = load;

  async function undoNow(item?: PantryItem): Promise<void> {
    const current = captureSessionScope();
    const before = item ?? undoOffer.value?.item;
    if (!before) return;
    // This item's offer does not run out while the request is on its way. A later change's
    // offer keeps its own timer.
    const offered = () =>
      undoOffer.value?.item.ingredientId === before.ingredientId;
    if (offered()) stopUndoTimer();
    const target = before.usedUp ? "usedUp" : "present";
    await saveNow(before.ingredientId, target, "restore");
    if (!current()) return;
    // A success closed the offer already; after a server error it closes too.
    if (unsent.value === null && offered()) closeUndo();
  }

  const add = inOrder((ingredient: { id: number; name: string }) =>
    saveNow(ingredient.id, "present", "add"),
  );
  const useUp = inOrder((id: number) => tickNow(id, "usedUp"));
  const putBack = inOrder((id: number) => tickNow(id, "present"));
  const remove = inOrder(removeNow);
  const undo = inOrder(undoNow);

  return {
    items,
    loaded,
    isEmpty,
    failure,
    unsent,
    offlineSince,
    load,
    loading,
    retry,
    add,
    remove,
    useUp,
    putBack,
    undoOffer,
    undo,
  };
}
