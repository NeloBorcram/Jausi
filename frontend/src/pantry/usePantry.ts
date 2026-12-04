import { computed, onScopeDispose, ref, watch, type Ref } from "vue";
import { request, type ApiError, type ApiResult } from "../api/client";
import type { components } from "../api/schema";
import { isUnreachable, readPantry, savePantry } from "../offline/offlineCache";
import { writesBlocked } from "../offline/offlineStatus";

/** Pantry page logic (US-01 to US-03). */
export type PantryItem = components["schemas"]["PantryItem"];

/** Failed request, translated with errorText() from ../i18n. */
export type PantryFailure =
  { kind: "offline" } | { kind: "error"; error: ApiError };

/** A change that failed without a connection; its message stays until the next attempt. */
export type UnsentChange = {
  action: "add" | "delete" | "restore";
  ingredientId: number;
};

export type Pantry = {
  /** Items in the order shown: alphabetical by name, as GET /pantry returns them. */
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
  load: () => Promise<void>;
  /** true while a GET /pantry is running. */
  loading: Ref<boolean>;
  /** Repeats the failed load ("Erneut versuchen"). */
  retry: () => Promise<void>;
  /** PUT /pantry/{ingredientId}; idempotent. */
  add: (ingredient: { id: number; name: string }) => Promise<void>;
  /** DELETE /pantry/{ingredientId} without confirmation. */
  remove: (ingredientId: number) => Promise<void>;
  /** The item removed last while its undo window is open; null otherwise. */
  lastRemoved: Ref<PantryItem | null>;
  /**
   * Puts the given item back (PUT /pantry/{ingredientId}) and closes the undo window. The item
   * is the one the user saw in the undo message when clicking; without it lastRemoved is used.
   */
  undoRemove: (item?: PantryItem) => Promise<void>;
};

export type PantryOptions = {
  /** How long the undo window stays open after a removal; default 5000 ms. */
  undoTimeoutMs?: number;
};

function byName(a: PantryItem, b: PantryItem): number {
  return a.name.localeCompare(b.name, "de");
}

export function usePantry(options: PantryOptions = {}): Pantry {
  const items = ref<PantryItem[]>([]);
  const loaded = ref(false);
  const isEmpty = computed(() => loaded.value && items.value.length === 0);
  const failure = ref<PantryFailure | null>(null);
  const offlineSince = ref<Date | null>(null);

  function fail(result: Extract<ApiResult<unknown>, { ok: false }>): void {
    // A proxy error counts as no connection (US-30).
    failure.value =
      result.kind === "offline" || isUnreachable(result)
        ? { kind: "offline" }
        : { kind: "error", error: result.error };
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
    const { action, ingredientId } = change;
    const there = items.value.some((i) => i.ingredientId === ingredientId);
    if (there === (action === "delete")) return;
    unsent.value = null;
    if (lastRemoved.value?.ingredientId === ingredientId) closeUndo();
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

  async function load(): Promise<void> {
    loading.value = true;
    try {
      await fetchList();
    } finally {
      loading.value = false;
    }
  }

  async function fetchList(): Promise<void> {
    const result = await request("get", "/pantry");
    if (!result.ok) {
      // Unreachable server: show the copy of the last connection, read-only (US-30).
      const copy = isUnreachable(result) ? readPantry() : null;
      if (copy === null) return fail(result);
      items.value = copy.data;
      loaded.value = true;
      failure.value = null;
      offlineSince.value = copy.savedAt;
      return;
    }
    items.value = result.data;
    loaded.value = true;
    failure.value = null;
    offlineSince.value = null;
    savePantry(result.data, new Date());
    settleUnsent();
  }

  /** Changes run one after another, so a removal never overtakes an add that is still in flight. */
  let queue: Promise<unknown> = Promise.resolve();
  function inOrder<A extends unknown[]>(
    action: (...args: A) => Promise<void>,
  ): (...args: A) => Promise<void> {
    return (...args) => {
      const run = queue.then(() => action(...args));
      queue = run.catch(() => undefined);
      return run;
    };
  }

  async function addNow(
    ingredient: { id: number; name: string },
    action: "add" | "restore" = "add",
  ): Promise<void> {
    unsent.value = null;
    const result = await request("put", "/pantry/{ingredientId}", {
      params: { ingredientId: ingredient.id },
    });
    if (!result.ok) {
      return failChange(result, { action, ingredientId: ingredient.id });
    }
    const others = items.value.filter(
      (item) => item.ingredientId !== result.data.ingredientId,
    );
    items.value = [...others, result.data].sort(byName);
    failure.value = null;
    // Back in the pantry, however it was added: there is nothing left to undo.
    if (lastRemoved.value?.ingredientId === ingredient.id) closeUndo();
    if (!loaded.value) {
      // The first load failed, so the list holds only this item: fetch the whole pantry now.
      const reloaded = await request("get", "/pantry");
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
  const lastRemoved = ref<PantryItem | null>(null);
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
    lastRemoved.value = null;
  }
  onScopeDispose(closeUndo);
  // Nobody can undo without a connection: the offer waits and then gets its full time again.
  watch(writesBlocked, (blocked) => {
    if (lastRemoved.value === null) return;
    if (blocked) stopUndoTimer();
    else startUndoTimer();
  });

  async function removeNow(ingredientId: number): Promise<void> {
    unsent.value = null;
    const removed = items.value.find(
      (item) => item.ingredientId === ingredientId,
    );
    const result = await request("delete", "/pantry/{ingredientId}", {
      params: { ingredientId },
    });
    if (!result.ok) {
      return failChange(result, { action: "delete", ingredientId });
    }
    if (removed) {
      // A new removal replaces the offer and restarts the window.
      closeUndo();
      lastRemoved.value = removed;
      startUndoTimer();
    }
    items.value = items.value.filter(
      (item) => item.ingredientId !== ingredientId,
    );
    failure.value = null;
    keepCopy();
  }

  /** Loading again is all a retry needs: GET /pantry is safe to repeat. */
  const retry = load;

  async function undoNow(item?: PantryItem): Promise<void> {
    const removed = item ?? lastRemoved.value;
    if (removed === null) return;
    // This item's offer does not run out while the request is on its way. A later removal's
    // offer keeps its own timer.
    const offered = () =>
      lastRemoved.value?.ingredientId === removed.ingredientId;
    if (offered()) stopUndoTimer();
    await addNow({ id: removed.ingredientId, name: removed.name }, "restore");
    // A success closed the offer already; after a server error it closes too.
    if (unsent.value === null && offered()) closeUndo();
  }

  const add = inOrder((ingredient: { id: number; name: string }) =>
    addNow(ingredient),
  );
  const remove = inOrder(removeNow);
  const undoRemove = inOrder(undoNow);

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
    lastRemoved,
    undoRemove,
  };
}
