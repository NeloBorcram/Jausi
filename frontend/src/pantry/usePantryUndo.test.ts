import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import {
  resetOfflineStorage,
  setOfflineStorage,
} from "../offline/offlineCache";
import { memoryStorage } from "../offline/testStorage";
import { usePantry, type PantryItem } from "./usePantry";

// US-03 AK 2 + undo bar: removal stays immediate (no confirmation); afterwards the removed item
// can be put back for a short time. Fake timers drive the undo window.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

type Ingredient = { id: number; name: string };
const KAROTTE: Ingredient = { id: 5, name: "Karotte" };
const REIS: Ingredient = { id: 108, name: "Reis" };
const TOMATE: Ingredient = { id: 1, name: "Tomate" };
const item = (i: Ingredient): PantryItem => ({
  ingredientId: i.id,
  name: i.name,
});

let stored: Ingredient[];
let failPut: ApiResult<never> | null;
const offline: ApiResult<never> = { ok: false, kind: "offline" };

function idOf(options: unknown): number {
  return Number(
    (options as { params: { ingredientId: number } }).params.ingredientId,
  );
}
function calls(method: string): unknown[][] {
  return requestMock.mock.calls.filter((call) => call[0] === method);
}
const names = (p: { items: { value: PantryItem[] } }) =>
  p.items.value.map((i) => i.name);

beforeEach(() => {
  vi.useFakeTimers();
  setOfflineStorage(memoryStorage());
  stored = [KAROTTE, REIS, TOMATE];
  failPut = null;
  requestMock.mockReset();
  requestMock.mockImplementation((async (
    method: string,
    path: string,
    options?: unknown,
  ) => {
    if (method === "get" && path === "/pantry") {
      return { ok: true, data: stored.map(item) };
    }
    if (method === "put" && path === "/pantry/{ingredientId}") {
      if (failPut) return failPut;
      const id = idOf(options);
      const known = [KAROTTE, REIS, TOMATE].find((i) => i.id === id)!;
      if (!stored.some((i) => i.id === id)) {
        stored = [...stored, known].sort((a, b) =>
          a.name.localeCompare(b.name),
        );
      }
      return { ok: true, data: item(known) };
    }
    if (method === "delete" && path === "/pantry/{ingredientId}") {
      stored = stored.filter((i) => i.id !== idOf(options));
      return { ok: true, data: undefined };
    }
    throw new Error(`unexpected request ${method} ${path}`);
  }) as never);
});

afterEach(() => {
  vi.useRealTimers();
  resetOfflineStorage();
});

describe("pantry: undo after removal (US-03)", () => {
  it("starts without anything to undo", async () => {
    const pantry = usePantry();
    await pantry.load();
    expect(pantry.lastRemoved.value).toBeNull();
  });

  it("removal stays immediate and offers the removed item for undo", async () => {
    const pantry = usePantry();
    await pantry.load();

    await pantry.remove(5);

    expect(calls("delete")).toHaveLength(1);
    expect(names(pantry)).toEqual(["Reis", "Tomate"]);
    expect(pantry.lastRemoved.value).toEqual({
      ingredientId: 5,
      name: "Karotte",
    });
  });

  it("undo re-adds the ingredient with PUT and restores the sorted list", async () => {
    const pantry = usePantry();
    await pantry.load();
    await pantry.remove(5);

    await pantry.undoRemove();

    expect(requestMock).toHaveBeenCalledWith("put", "/pantry/{ingredientId}", {
      params: { ingredientId: 5 },
    });
    expect(names(pantry)).toEqual(["Karotte", "Reis", "Tomate"]);
    expect(pantry.lastRemoved.value).toBeNull();
    expect(pantry.failure.value).toBeNull();
  });

  it("the undo offer disappears after the default 5 seconds; the removal stays", async () => {
    const pantry = usePantry();
    await pantry.load();
    await pantry.remove(5);

    await vi.advanceTimersByTimeAsync(4900);
    expect(pantry.lastRemoved.value).not.toBeNull();
    await vi.advanceTimersByTimeAsync(200);

    expect(pantry.lastRemoved.value).toBeNull();
    expect(names(pantry)).toEqual(["Reis", "Tomate"]);
    expect(calls("put")).toHaveLength(0);
  });

  it("the timeout is configurable", async () => {
    const pantry = usePantry({ undoTimeoutMs: 200 });
    await pantry.load();
    await pantry.remove(5);

    await vi.advanceTimersByTimeAsync(250);

    expect(pantry.lastRemoved.value).toBeNull();
  });

  it("a second removal replaces the offer; the first removal stays done", async () => {
    const pantry = usePantry();
    await pantry.load();
    await pantry.remove(5);
    await pantry.remove(1);

    expect(pantry.lastRemoved.value).toEqual({
      ingredientId: 1,
      name: "Tomate",
    });
    await pantry.undoRemove();

    expect(names(pantry)).toEqual(["Reis", "Tomate"]);
    expect(calls("put")).toHaveLength(1);
    expect(pantry.lastRemoved.value).toBeNull();
  });

  it("a second removal restarts the timeout for the new offer", async () => {
    const pantry = usePantry();
    await pantry.load();
    await pantry.remove(5);
    await vi.advanceTimersByTimeAsync(4000);
    await pantry.remove(1);

    await vi.advanceTimersByTimeAsync(2000);

    expect(pantry.lastRemoved.value).toEqual({
      ingredientId: 1,
      name: "Tomate",
    });
  });

  it("undo after the timeout does nothing", async () => {
    const pantry = usePantry();
    await pantry.load();
    await pantry.remove(5);
    await vi.advanceTimersByTimeAsync(6000);

    await pantry.undoRemove();

    expect(calls("put")).toHaveLength(0);
    expect(names(pantry)).toEqual(["Reis", "Tomate"]);
  });

  it("undo while offline fails: the item stays removed and the offer stays", async () => {
    const pantry = usePantry();
    await pantry.load();
    await pantry.remove(5);
    failPut = offline;

    await pantry.undoRemove();

    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(names(pantry)).toEqual(["Reis", "Tomate"]);
    expect(pantry.lastRemoved.value).toEqual({
      ingredientId: 5,
      name: "Karotte",
    });
  });

  it("a failed removal offers no undo", async () => {
    const pantry = usePantry();
    await pantry.load();
    requestMock.mockImplementationOnce((async () => offline) as never);

    await pantry.remove(5);

    expect(pantry.lastRemoved.value).toBeNull();
    expect(names(pantry)).toEqual(["Karotte", "Reis", "Tomate"]);
  });
});
