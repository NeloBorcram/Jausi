import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { sessionRevision, useSession } from "../account/useSession";
import { request, type ApiResult } from "../api/client";
import { useShoppingWorkspace } from "./useShoppingWorkspace";
import type { ShoppingItem, ShoppingList, ShoppingListSummary } from "./types";

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

vi.mock("../offline/offlineStatus", async () => {
  const { ref } = await import("vue");
  const status = ref(false);
  return { writesBlocked: status, status };
});

const requestMock = vi.mocked(request);
const session = useSession();
let scope: ReturnType<typeof effectScope> | null = null;
const enabled = ref(true);

const flour: ShoppingItem = {
  id: 21,
  ingredientId: 119,
  name: "Flour",
  category: "PANTRY",
  quantityText: null,
  amount: 750,
  unit: "G",
  stockAmount: 200,
  packSize: 1000,
  missingAmount: 550,
  packages: 1,
  checked: false,
};
const list: ShoppingList = {
  id: 1,
  name: "Dinner",
  items: [flour],
};
const second: ShoppingList = { id: 2, name: "Tomorrow", items: [] };
const summary = (data: ShoppingList): ShoppingListSummary => ({
  id: data.id,
  name: data.name,
  itemCount: data.items.length,
  checkedCount: data.items.filter((item) => item.checked).length,
});
const summaries = [summary(list), summary(second)];
function reply<T>(data: T): ApiResult<T> {
  return { ok: true, data };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function workspace() {
  const current = effectScope();
  scope = current;
  return current.run(() => useShoppingWorkspace(() => enabled.value))!;
}

async function opened() {
  const result = workspace();
  requestMock.mockResolvedValueOnce(reply(summaries));
  await result.loadLists();
  requestMock.mockResolvedValueOnce(reply(list));
  await result.openList(list.id);
  return result;
}

beforeEach(async () => {
  const { status } = (await import("../offline/offlineStatus")) as unknown as {
    status: { value: boolean };
  };
  status.value = false;
  session.state.value = "signedIn";
  session.accountId.value = "1";
  session.email.value = "cook@example.test";
  sessionRevision.value++;
  enabled.value = true;
  requestMock.mockReset();
});
afterEach(() => {
  scope?.stop();
  scope = null;
});

describe("shopping workspace: private list and server-acknowledged writes", () => {
  it("does not call private endpoints without a feature grant, a verified identity or connectivity", async () => {
    const subject = workspace();
    enabled.value = false;
    expect(await subject.loadLists()).toBe(false);
    expect(await subject.createList("Dinner")).toBe(false);
    enabled.value = true;
    session.accountId.value = null;
    expect(await subject.loadLists()).toBe(false);
    session.accountId.value = "1";
    session.state.value = "unknown";
    expect(await subject.loadLists()).toBe(false);
    session.state.value = "signedIn";
    const { status } =
      (await import("../offline/offlineStatus")) as unknown as {
        status: { value: boolean };
      };
    status.value = true;
    expect(await subject.loadLists()).toBe(false);
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("discards a late response from another account even after new data loads", async () => {
    const subject = workspace();
    const late = deferred<ApiResult<ShoppingListSummary[]>>();
    requestMock.mockReturnValueOnce(late.promise);
    const old = subject.loadLists();
    session.accountId.value = "2";
    session.email.value = "other@example.test";
    sessionRevision.value++;
    expect(subject.lists.value).toEqual([]);
    requestMock.mockResolvedValueOnce(reply([summary(second)]));
    expect(await subject.loadLists()).toBe(true);
    late.resolve(reply([summary(list)]));
    expect(await old).toBe(false);
    expect(subject.lists.value).toEqual([summary(second)]);
    expect(subject.busy.value).toBe(false);
  });

  it("submits all recipe items in one batch, never changing the preview optimistically", async () => {
    const subject = await opened();
    const items = [
      {
        ingredientId: 119,
        category: "PANTRY" as const,
        amount: 500,
        unit: "G" as const,
      },
      {
        ingredientId: 1,
        category: "PRODUCE" as const,
        amount: 3,
        unit: "COUNT" as const,
      },
    ];
    const result = deferred<ApiResult<ShoppingList>>();
    requestMock.mockReturnValueOnce(result.promise);
    const pending = subject.addItems(list.id, items);
    expect(subject.list.value).toEqual(list);
    expect(await subject.addItems(list.id, items)).toBe(false);
    expect(requestMock.mock.calls.filter(([verb]) => verb === "post")).toEqual([
      [
        "post",
        "/shopping-lists/{listId}/items",
        { params: { listId: list.id }, body: { items } },
      ],
    ]);
    const updated = {
      ...list,
      items: [{ ...flour, amount: 1250, missingAmount: 1050, packages: 2 }],
    };
    result.resolve(reply(updated));
    expect(await pending).toBe(true);
    expect(subject.list.value).toEqual(updated);
  });

  it("checks a row only after a successful returned list; a 409 preserves current state", async () => {
    const subject = await opened();
    requestMock.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 409,
      error: { code: "CONFLICT", fields: [] },
    });
    expect(await subject.setChecked(flour.id, true)).toBe(false);
    expect(subject.list.value?.items[0]?.checked).toBe(false);
    const delayed = deferred<ApiResult<ShoppingList>>();
    requestMock.mockReturnValueOnce(delayed.promise);
    const pending = subject.setChecked(flour.id, true);
    expect(subject.list.value?.items[0]?.checked).toBe(false);
    delayed.resolve(reply({ ...list, items: [{ ...flour, checked: true }] }));
    expect(await pending).toBe(true);
    expect(subject.list.value?.items[0]?.checked).toBe(true);
    expect(
      subject.lists.value.find((row) => row.id === list.id)?.checkedCount,
    ).toBe(1);
  });

  it("never tries to mutate a row from another shopping list", async () => {
    const subject = await opened();
    requestMock.mockResolvedValueOnce(reply(second));
    expect(await subject.openList(second.id)).toBe(true);
    requestMock.mockClear();
    expect(await subject.setChecked(flour.id, true)).toBe(false);
    expect(await subject.deleteItem(flour.id)).toBe(false);
    expect(
      await subject.addItems(99, [{ ingredientId: 1, category: "PRODUCE" }]),
    ).toBe(false);
    expect(requestMock).not.toHaveBeenCalled();
    expect(subject.list.value).toEqual(second);
  });
});

describe("shopping favorites", () => {
  const favorite = {
    id: 17,
    ingredientId: 119,
    name: "Flour",
    category: "PANTRY" as const,
    quantityText: null,
    amount: 750,
    unit: "G" as const,
    packSize: 1000,
  };

  it("loads own reusable templates and stars a row using server state", async () => {
    const subject = await opened();
    requestMock.mockResolvedValueOnce(reply([]));
    expect(await subject.loadFavorites()).toBe(true);
    expect(subject.favoritesLoaded.value).toBe(true);
    expect(requestMock).toHaveBeenLastCalledWith("get", "/shopping-favorites");
    requestMock.mockResolvedValueOnce(reply([favorite]));
    expect(await subject.toggleFavorite(flour)).toBe(true);
    expect(requestMock).toHaveBeenLastCalledWith(
      "post",
      "/shopping-lists/{listId}/items/{itemId}/favorite",
      { params: { listId: list.id, itemId: flour.id } },
    );
    expect(subject.favorites.value).toEqual([favorite]);
    expect(subject.favoriteFor(flour)?.id).toBe(favorite.id);
    requestMock.mockResolvedValueOnce(reply([]));
    expect(await subject.toggleFavorite(flour)).toBe(true);
    expect(requestMock).toHaveBeenLastCalledWith(
      "delete",
      "/shopping-favorites/{favoriteId}",
      { params: { favoriteId: favorite.id } },
    );
    expect(subject.favorites.value).toEqual([]);
  });

  it("reuses quantity and pack, not a stale stock amount or checked state", async () => {
    const subject = await opened();
    requestMock.mockResolvedValueOnce(reply([favorite]));
    await subject.loadFavorites();
    requestMock.mockResolvedValueOnce(reply(list));
    expect(await subject.addFavorite(favorite.id)).toBe(true);
    expect(requestMock).toHaveBeenLastCalledWith(
      "post",
      "/shopping-lists/{listId}/items",
      {
        params: { listId: list.id },
        body: {
          items: [
            {
              ingredientId: 119,
              name: null,
              category: "PANTRY",
              quantityText: null,
              amount: 750,
              unit: "G",
              packSize: 1000,
            },
          ],
        },
      },
    );
    expect(await subject.addFavorite(999)).toBe(false);
  });

  it("discards old-account favorite responses", async () => {
    const subject = await opened();
    const late = deferred<ApiResult<(typeof favorite)[]>>();
    requestMock.mockReturnValueOnce(late.promise);
    const old = subject.loadFavorites();
    session.accountId.value = "2";
    session.email.value = "other@example.test";
    sessionRevision.value++;
    expect(subject.favoritesLoaded.value).toBe(false);
    expect(subject.favorites.value).toEqual([]);
    late.resolve(reply([favorite]));
    expect(await old).toBe(false);
    expect(subject.favorites.value).toEqual([]);
  });
});
