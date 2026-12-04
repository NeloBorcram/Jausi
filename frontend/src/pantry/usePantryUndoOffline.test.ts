import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOffline } from "../api/client";
import {
  resetOfflineStorage,
  setOfflineStorage,
} from "../offline/offlineCache";
import { memoryStorage } from "../offline/testStorage";
import { usePantry } from "./usePantry";

// How long the undo offer lives around a lost connection. The real API client runs against a
// stubbed fetch, so the connection state is the app's own.

const KAROTTE = { ingredientId: 5, name: "Karotte" };
const TOMATE = { ingredientId: 1, name: "Tomate" };
const MEHL = { ingredientId: 9, name: "Mehl" };

const fetchMock = vi.fn<typeof fetch>();
let stored: (typeof KAROTTE)[];
let online: boolean;
/** While set, DELETE requests wait for it. */
let holdDelete: Promise<void> | null;

beforeEach(() => {
  vi.useFakeTimers();
  setOfflineStorage(memoryStorage());
  isOffline.value = false;
  stored = [KAROTTE, TOMATE];
  online = true;
  holdDelete = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    if (!online) throw new TypeError("Failed to fetch");
    const method = init?.method ?? "GET";
    if (method === "GET") return Response.json(stored);
    const id = Number(String(input).split("/").pop());
    if (method === "DELETE") {
      await holdDelete;
      stored = stored.filter((i) => i.ingredientId !== id);
      return new Response(null, { status: 204 });
    }
    const known = [KAROTTE, TOMATE, MEHL].find((i) => i.ingredientId === id)!;
    stored = [...stored.filter((i) => i.ingredientId !== id), known];
    return Response.json(known);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  isOffline.value = false;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  resetOfflineStorage();
});

async function pantryWithFailedUndo() {
  const pantry = usePantry();
  await pantry.load();
  await pantry.remove(KAROTTE.ingredientId);
  online = false;
  await pantry.undoRemove();
  expect(pantry.unsent.value?.action).toBe("restore");
  return pantry;
}

/** What happens on reconnect: the page reloads and the server answers. */
async function reconnect(pantry: ReturnType<typeof usePantry>): Promise<void> {
  online = true;
  await pantry.load();
  await vi.advanceTimersByTimeAsync(0);
}

describe("undo offer after a failed offline undo", () => {
  it("stays as long as there is no connection", async () => {
    const pantry = await pantryWithFailedUndo();

    await vi.advanceTimersByTimeAsync(60_000);

    expect(pantry.lastRemoved.value).toEqual(KAROTTE);
  });

  it("gets the normal undo time again on reconnect, then expires", async () => {
    const pantry = await pantryWithFailedUndo();
    await vi.advanceTimersByTimeAsync(60_000);

    await reconnect(pantry);

    await vi.advanceTimersByTimeAsync(4000);
    expect(pantry.lastRemoved.value).toEqual(KAROTTE);
    await vi.advanceTimersByTimeAsync(2000);
    expect(pantry.lastRemoved.value).toBeNull();
  });

  it("closes, with its message, when the same item is added again", async () => {
    const pantry = await pantryWithFailedUndo();
    await reconnect(pantry);

    await pantry.add({ id: KAROTTE.ingredientId, name: KAROTTE.name });

    expect(pantry.lastRemoved.value).toBeNull();
    expect(pantry.unsent.value).toBeNull();
  });
});

describe("leftover message of a failed change", () => {
  async function pantryWithFailedRemove() {
    const pantry = usePantry();
    await pantry.load();
    online = false;
    await pantry.remove(KAROTTE.ingredientId);
    expect(pantry.unsent.value?.action).toBe("delete");
    return pantry;
  }

  for (const [failed, prepare] of [
    ["restore", pantryWithFailedUndo],
    ["delete", pantryWithFailedRemove],
  ] as const) {
    for (const [next, change] of [
      [
        "add",
        (pantry: ReturnType<typeof usePantry>) =>
          pantry.add({ id: MEHL.ingredientId, name: MEHL.name }),
      ],
      [
        "removal",
        (pantry: ReturnType<typeof usePantry>) =>
          pantry.remove(TOMATE.ingredientId),
      ],
    ] as const) {
      it(`of a ${failed} disappears on the next ${next}`, async () => {
        const pantry = await prepare();
        await reconnect(pantry);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(pantry.unsent.value?.action).toBe(failed);

        await change(pantry);

        expect(pantry.unsent.value).toBeNull();
      });
    }
  }
});

describe("undo tapped while another removal is in flight", () => {
  it("the later removal's offer keeps its timer", async () => {
    const pantry = usePantry();
    await pantry.load();
    await pantry.remove(KAROTTE.ingredientId);
    let release = () => {};
    holdDelete = new Promise<void>((resolve) => (release = resolve));
    const removal = pantry.remove(TOMATE.ingredientId);
    const undo = pantry.undoRemove(KAROTTE);

    release();
    await Promise.all([removal, undo]);

    expect(pantry.items.value).toEqual([KAROTTE]);
    expect(pantry.lastRemoved.value).toEqual(TOMATE);
    await vi.advanceTimersByTimeAsync(6000);
    expect(pantry.lastRemoved.value).toBeNull();
  });
});
