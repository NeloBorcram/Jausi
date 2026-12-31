import { FAVORITES_TTL, readSessionData } from "../account/sessionReads";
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
  ShoppingMemberState,
} from "./types";

/** The list is private and not cached. In-flight data and mutations belong only
 * to the current signed-in identity and live feature grant. */
export function useShoppingWorkspace(enabled: () => boolean) {
  const session = useSession();
  const lists = ref<ShoppingListSummary[]>([]);
  const list = ref<ShoppingList | null>(null);
  const loaded = ref(false);
  const favorites = ref<ShoppingFavorite[]>([]);
  const memberState = ref<ShoppingMemberState | null>(null);
  const inviteCode = ref<string | null>(null);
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
  const isOwner = computed(
    () => list.value !== null && list.value.access !== "EDITOR",
  );
  let generation = 0;
  let disposed = false;

  function clearMemberState(): void {
    memberState.value = null;
    inviteCode.value = null;
  }

  watch(() => list.value?.id, clearMemberState, { flush: "sync" });

  function invalidate(): void {
    generation++;
    lists.value = [];
    list.value = null;
    loaded.value = false;
    favorites.value = [];
    clearMemberState();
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
    rejected?: (status: number) => void,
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
        if (result.kind === "error") rejected?.(result.status);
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
      ...(data.archived !== undefined ? { archived: data.archived } : {}),
      ...(data.shared !== undefined ? { shared: data.shared } : {}),
      ...(data.keepActive !== undefined ? { keepActive: data.keepActive } : {}),
      ...(data.access ? { access: data.access } : {}),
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

  /** The remembered id only starts the independent HTTP read early. Both responses must
   * confirm current access before accepting a list; never display a cached shared list. */
  function loadListsWithHint(id: number): Promise<boolean> {
    if (busy.value || !available.value) return Promise.resolve(false);
    list.value = null;
    return run(
      async () => {
        const [index, detail] = await Promise.all([
          request("get", "/shopping-lists"),
          request("get", "/shopping-lists/{listId}", {
            params: { listId: id },
          }),
        ]);
        if (!index.ok) return index;
        return { ok: true, data: { index: index.data, detail } } as const;
      },
      "load",
      ({ index, detail }) => {
        lists.value = index;
        loaded.value = true;
        if (
          index.some((entry) => entry.id === id && !entry.archived) &&
          detail.ok &&
          detail.data.id === id &&
          !detail.data.archived
        )
          acceptList(detail.data);
      },
    );
  }

  function openList(listId: number): Promise<boolean> {
    if (busy.value || !available.value) return Promise.resolve(false);
    if (!lists.value.some((entry) => entry.id === listId))
      return Promise.resolve(false);
    // Never leave another list visible while a new target is being loaded.
    if (list.value?.id !== listId) list.value = null;
    return run(
      () => request("get", "/shopping-lists/{listId}", { params: { listId } }),
      "load",
      acceptList,
      (status) => {
        if (status === 404) {
          list.value = null;
          lists.value = lists.value.filter((entry) => entry.id !== listId);
        }
      },
    );
  }

  function createList(name: string): Promise<boolean> {
    return run(
      () => request("post", "/shopping-lists", { body: { name } }),
      "write",
      acceptList,
    );
  }

  function closeList(): void {
    list.value = null;
  }

  function finishList(
    pantry: "PERSONAL" | "HOUSEHOLD" = "PERSONAL",
  ): Promise<boolean> {
    if (!isOwner.value || !list.value || list.value.archived)
      return Promise.resolve(false);
    return run(
      () =>
        request("post", "/shopping-lists/{listId}/finish", {
          params: { listId: list.value!.id },
          ...(pantry === "HOUSEHOLD" ? { body: { pantry } } : {}),
        }),
      "write",
      acceptList,
    );
  }

  function setRetention(keepActive: boolean): Promise<boolean> {
    if (!isOwner.value || !list.value || list.value.archived)
      return Promise.resolve(false);
    return run(
      () =>
        request("put", "/shopping-lists/{listId}/retention", {
          params: { listId: list.value!.id },
          body: { keepActive },
        }),
      "write",
      acceptList,
    );
  }

  function clearReceived(): Promise<boolean> {
    if (!isOwner.value || !list.value || list.value.archived)
      return Promise.resolve(false);
    return run(
      () =>
        request("delete", "/shopping-lists/{listId}/received", {
          params: { listId: list.value!.id },
        }),
      "write",
      acceptList,
    );
  }

  function renameList(name: string): Promise<boolean> {
    if (!isOwner.value) return Promise.resolve(false);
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
    if (!list.value || !isOwner.value) return Promise.resolve(false);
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
    if (
      !items.length ||
      !lists.value.some((entry) => entry.id === listId && !entry.archived)
    )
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

  function loadFavorites(warm = false): Promise<boolean> {
    return run(
      async () =>
        (
          await readSessionData(
            "shopping-favorites",
            FAVORITES_TTL,
            () => request("get", "/shopping-favorites"),
            warm,
          )
        ).result,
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

  function loadMembers(): Promise<boolean> {
    if (!list.value || !isOwner.value) return Promise.resolve(false);
    const listId = list.value.id;
    return run(
      () =>
        request("get", "/shopping-lists/{listId}/members", {
          params: { listId },
        }),
      "load",
      (state) => {
        if (list.value?.id !== listId) return;
        // A refresh after the code was accepted or revoked must clear its plaintext.
        if (
          state.invitationExpiresAt !==
            memberState.value?.invitationExpiresAt ||
          state.invitationExpiresAt === null
        ) {
          inviteCode.value = null;
        }
        memberState.value = state;
        reflectMembers(listId, state);
      },
    );
  }

  function reflectMembers(listId: number, state: ShoppingMemberState): void {
    const shared = state.members.length > 0;
    if (list.value?.id === listId) list.value = { ...list.value, shared };
    lists.value = lists.value.map((entry) =>
      entry.id === listId ? { ...entry, shared } : entry,
    );
  }

  function issueInvite(inviterName?: string): Promise<boolean> {
    if (!list.value || !isOwner.value || !memberState.value)
      return Promise.resolve(false);
    const listId = list.value.id;
    inviteCode.value = null;
    return run(
      () =>
        request("post", "/shopping-lists/{listId}/members/invitation", {
          params: { listId },
          ...(inviterName ? { body: { inviterName } } : {}),
        }),
      "write",
      (data) => {
        if (list.value?.id !== listId || !memberState.value) return;
        inviteCode.value = data.code;
        memberState.value = {
          ...memberState.value,
          invitationExpiresAt: data.expiresAt,
        };
      },
    );
  }

  function cancelInvite(): Promise<boolean> {
    if (!list.value || !isOwner.value || !memberState.value)
      return Promise.resolve(false);
    const listId = list.value.id;
    inviteCode.value = null;
    return run(
      () =>
        request("delete", "/shopping-lists/{listId}/members/invitation", {
          params: { listId },
        }),
      "write",
      (state) => {
        if (list.value?.id === listId) {
          memberState.value = state;
          reflectMembers(listId, state);
        }
      },
    );
  }

  function revokeMember(membershipId: number): Promise<boolean> {
    if (
      !list.value ||
      !isOwner.value ||
      !memberState.value?.members.some((entry) => entry.id === membershipId)
    )
      return Promise.resolve(false);
    const listId = list.value.id;
    return run(
      () =>
        request("delete", "/shopping-lists/{listId}/members/{membershipId}", {
          params: { listId, membershipId },
        }),
      "write",
      (state) => {
        if (list.value?.id === listId) {
          memberState.value = state;
          reflectMembers(listId, state);
        }
      },
    );
  }

  async function acceptInvite(code: string): Promise<number | null> {
    const trimmed = code.trim();
    if (!/^[A-Za-z0-9_-]{43}$/.test(trimmed)) return null;
    let accepted: number | null = null;
    const ok = await run(
      () =>
        request("post", "/shopping-invitations/accept", {
          body: { code: trimmed },
        }),
      "write",
      (data) => {
        accepted = data.listId;
      },
    );
    return ok ? accepted : null;
  }

  function leaveList(): Promise<boolean> {
    if (!list.value || isOwner.value) return Promise.resolve(false);
    const listId = list.value.id;
    return run(
      () =>
        request("delete", "/shopping-lists/{listId}/membership", {
          params: { listId },
        }),
      "write",
      () => {
        lists.value = lists.value.filter((entry) => entry.id !== listId);
        list.value = null;
      },
    );
  }

  return {
    lists,
    list,
    isOwner,
    memberState,
    inviteCode,
    loadMembers,
    issueInvite,
    cancelInvite,
    revokeMember,
    acceptInvite,
    leaveList,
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
    loadListsWithHint,
    openList,
    createList,
    closeList,
    finishList,
    setRetention,
    clearReceived,
    renameList,
    deleteList,
    addItems,
    setChecked,
    editItem,
    deleteItem,
  };
}
