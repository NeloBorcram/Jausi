import { computed, onScopeDispose, ref, watch } from "vue";
import { captureSessionScope } from "../account/sessionScope";
import {
  sessionRevision,
  useSession,
  validAccountId,
} from "../account/useSession";
import { request, type ApiResult } from "../api/client";
import { writesBlocked } from "../offline/offlineStatus";
import type {
  ShoppingFavorite,
  ShoppingItem,
  ShoppingItemEdit,
  ShoppingItemInput,
  ShoppingList,
  ShoppingListSummary,
} from "./types";

/** The list is private and not cached. In-flight data and mutations belong only
 * to the current signed-in identity and live feature grant. */
export function useShoppingWorkspace(enabled: () => boolean) {
  const session = useSession();
  const lists = ref<ShoppingListSummary[]>([]);
  const list = ref<ShoppingList | null>(null);
  const loaded = ref(false);
  const favorites = ref<ShoppingFavorite[]>([]);
  const favoritesLoaded = ref(false);
  const busy = ref(false);
  const failure = ref<"load" | "write" | "uncertain" | null>(null);
  const available = computed(
    () =>
      enabled() &&
      session.state.value === "signedIn" &&
      !!session.email.value &&
      validAccountId(session.accountId.value) &&
      !writesBlocked.value,
  );
  let generation = 0;
  let disposed = false;

  function invalidate(): void {
    generation++;
    lists.value = [];
    list.value = null;
    loaded.value = false;
    favorites.value = [];
    favoritesLoaded.value = false;
    busy.value = false;
    failure.value = null;
  }

  watch(
    [available, session.accountId, session.email, sessionRevision],
    invalidate,
    { flush: "sync" },
  );
  onScopeDispose(() => {
    disposed = true;
    invalidate();
  });

  async function run<T>(
    perform: () => Promise<ApiResult<T>>,
    kind: "load" | "write",
    apply: (data: T) => void,
  ): Promise<boolean> {
    if (!available.value || busy.value || disposed) return false;
    const runGeneration = generation;
    const scope = captureSessionScope();
    const current = () =>
      !disposed && runGeneration === generation && scope() && available.value;
    busy.value = true;
    failure.value = null;
    try {
      const result = await perform();
      if (!current()) return false;
      if (!result.ok) {
        failure.value =
          kind === "write" &&
          (result.kind === "offline" || result.status >= 500)
            ? "uncertain"
            : kind;
        return false;
      }
      apply(result.data);
      return true;
    } catch {
      if (current()) failure.value = kind === "write" ? "uncertain" : "load";
      return false;
    } finally {
      if (current()) busy.value = false;
    }
  }

  function acceptList(data: ShoppingList): void {
    list.value = data;
    const summary: ShoppingListSummary = {
      id: data.id,
      name: data.name,
      itemCount: data.items.length,
      checkedCount: data.items.filter((item) => item.checked).length,
    };
    lists.value = [
      summary,
      ...lists.value.filter((entry) => entry.id !== data.id),
    ].sort((a, b) => b.id - a.id);
  }

  function loadLists(): Promise<boolean> {
    return run(
      () => request("get", "/shopping-lists"),
      "load",
      (data) => {
        lists.value = data;
        if (list.value && !data.some((entry) => entry.id === list.value!.id)) {
          list.value = null;
        }
        loaded.value = true;
      },
    );
  }

  function openList(listId: number): Promise<boolean> {
    if (!lists.value.some((entry) => entry.id === listId))
      return Promise.resolve(false);
    // Never leave another list visible while a new target is being loaded.
    if (list.value?.id !== listId) list.value = null;
    return run(
      () => request("get", "/shopping-lists/{listId}", { params: { listId } }),
      "load",
      acceptList,
    );
  }

  function createList(name: string): Promise<boolean> {
    return run(
      () => request("post", "/shopping-lists", { body: { name } }),
      "write",
      acceptList,
    );
  }

  function renameList(name: string): Promise<boolean> {
    if (!list.value) return Promise.resolve(false);
    return run(
      () =>
        request("put", "/shopping-lists/{listId}", {
          params: { listId: list.value!.id },
          body: { name },
        }),
      "write",
      acceptList,
    );
  }

  function deleteList(): Promise<boolean> {
    if (!list.value) return Promise.resolve(false);
    const listId = list.value.id;
    return run(
      () =>
        request("delete", "/shopping-lists/{listId}", {
          params: { listId },
        }),
      "write",
      () => {
        lists.value = lists.value.filter((entry) => entry.id !== listId);
        list.value = null;
      },
    );
  }

  function addItems(
    listId: number,
    items: ShoppingItemInput[],
  ): Promise<boolean> {
    if (!items.length || !lists.value.some((entry) => entry.id === listId))
      return Promise.resolve(false);
    return run(
      () =>
        request("post", "/shopping-lists/{listId}/items", {
          params: { listId },
          body: { items },
        }),
      "write",
      acceptList,
    );
  }

  function setChecked(itemId: number, checked: boolean): Promise<boolean> {
    if (!list.value || !list.value.items.some((item) => item.id === itemId))
      return Promise.resolve(false);
    return run(
      () =>
        request("patch", "/shopping-lists/{listId}/items/{itemId}", {
          params: { listId: list.value!.id, itemId },
          body: { checked },
        }),
      "write",
      acceptList,
    );
  }

  function editItem(itemId: number, body: ShoppingItemEdit): Promise<boolean> {
    if (!list.value || !list.value.items.some((item) => item.id === itemId))
      return Promise.resolve(false);
    return run(
      () =>
        request("put", "/shopping-lists/{listId}/items/{itemId}", {
          params: { listId: list.value!.id, itemId },
          body,
        }),
      "write",
      acceptList,
    );
  }

  function deleteItem(itemId: number): Promise<boolean> {
    if (!list.value || !list.value.items.some((item) => item.id === itemId))
      return Promise.resolve(false);
    return run(
      () =>
        request("delete", "/shopping-lists/{listId}/items/{itemId}", {
          params: { listId: list.value!.id, itemId },
        }),
      "write",
      acceptList,
    );
  }

  function acceptFavorites(data: ShoppingFavorite[]): void {
    favorites.value = data;
    favoritesLoaded.value = true;
  }

  function loadFavorites(): Promise<boolean> {
    return run(
      () => request("get", "/shopping-favorites"),
      "load",
      acceptFavorites,
    );
  }

  function favoriteFor(item: ShoppingItem): ShoppingFavorite | undefined {
    return favorites.value.find((entry) =>
      item.ingredientId !== null
        ? entry.ingredientId === item.ingredientId
        : entry.ingredientId === null &&
          entry.category === item.category &&
          entry.name.toLowerCase() === item.name.toLowerCase(),
    );
  }

  function unstarFavorite(favoriteId: number): Promise<boolean> {
    if (!favorites.value.some((entry) => entry.id === favoriteId)) {
      return Promise.resolve(false);
    }
    return run(
      () =>
        request("delete", "/shopping-favorites/{favoriteId}", {
          params: { favoriteId },
        }),
      "write",
      acceptFavorites,
    );
  }

  function toggleFavorite(item: ShoppingItem): Promise<boolean> {
    if (
      !favoritesLoaded.value ||
      !list.value?.items.some((entry) => entry.id === item.id)
    ) {
      return Promise.resolve(false);
    }
    const existing = favoriteFor(item);
    if (existing) return unstarFavorite(existing.id);
    return run(
      () =>
        request("post", "/shopping-lists/{listId}/items/{itemId}/favorite", {
          params: { listId: list.value!.id, itemId: item.id },
        }),
      "write",
      acceptFavorites,
    );
  }

  function addFavorite(favoriteId: number): Promise<boolean> {
    const favorite = favorites.value.find((entry) => entry.id === favoriteId);
    if (!favorite || !list.value) return Promise.resolve(false);
    return addItems(list.value.id, [
      {
        ingredientId: favorite.ingredientId,
        name: favorite.ingredientId === null ? favorite.name : null,
        category: favorite.category,
        quantityText: favorite.quantityText,
        amount: favorite.amount,
        unit: favorite.unit,
        packSize: favorite.packSize,
      },
    ]);
  }

  return {
    lists,
    list,
    favorites,
    favoritesLoaded,
    loadFavorites,
    favoriteFor,
    toggleFavorite,
    unstarFavorite,
    addFavorite,
    loaded,
    busy,
    failure,
    available,
    loadLists,
    openList,
    createList,
    renameList,
    deleteList,
    addItems,
    setChecked,
    editItem,
    deleteItem,
  };
}
