import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import {
  resetOfflineStorage,
  setOfflineStorage,
} from "../offline/offlineCache";
import { memoryStorage } from "../offline/testStorage";
import { usePantry, type PantryItem } from "./usePantry";

// The undo restores exactly the item whose message the user saw when clicking, even when a later
// removal is still in flight; an undo clicked inside the window still happens after the window ends.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

type Ingredient = { id: number; name: string };
const A: Ingredient = { id: 5, name: "Karotte" };
const B: Ingredient = { id: 1, name: "Tomate" };
const C: Ingredient = { id: 108, name: "Reis" };
const item = (i: Ingredient): PantryItem => ({
  ingredientId: i.id,
  name: i.name,
});

let stored: Ingredient[];
/** Deletes of these ids wait until the test releases them. */
let held: Map<number, () => void>;
let holdIds: Set<number>;

function idOf(options: unknown): number {
  return Number(
    (options as { params: { ingredientId: number } }).params.ingredientId,
  );
}
const putIds = () =>
  requestMock.mock.calls
    .filter((call) => call[0] === "put")
    .map((call) => idOf(call[2]));
const names = (p: { items: { value: PantryItem[] } }) =>
  p.items.value.map((i) => i.name);

beforeEach(() => {
  vi.useFakeTimers();
  setOfflineStorage(memoryStorage());
  stored = [A, C, B].sort((x, y) => x.name.localeCompare(y.name));
  held = new Map();
  holdIds = new Set();
  requestMock.mockReset();
  requestMock.mockImplementation((async (
    method: string,
    path: string,
    options?: unknown,
  ): Promise<ApiResult<unknown>> => {
    if (method === "get" && path === "/pantry") {
      return { ok: true, data: stored.map(item) };
    }
    if (method === "put") {
      const id = idOf(options);
      const known = [A, B, C].find((i) => i.id === id)!;
      if (!stored.some((i) => i.id === id)) stored = [...stored, known];
      return { ok: true, data: item(known) };
    }
    if (method === "delete") {
      const id = idOf(options);
      if (holdIds.has(id)) {
        await new Promise<void>((resolve) => held.set(id, resolve));
      }
      stored = stored.filter((i) => i.id !== id);
      return { ok: true, data: undefined };
    }
    throw new Error(`unexpected request ${method} ${path}`);
  }) as never);
});

afterEach(() => {
  vi.useRealTimers();
  resetOfflineStorage();
});

describe("pantry: undo restores the item the user saw", () => {
  it("restores A when B's removal is still pending at the click", async () => {
    const pantry = usePantry();
    await pantry.load();
    await pantry.remove(A.id);
    const seen = pantry.lastRemoved.value!;
    expect(seen.name).toBe("Karotte");
    holdIds.add(B.id);
    const removingB = pantry.remove(B.id);
    await vi.advanceTimersByTimeAsync(0);

    const undoing = pantry.undoRemove(seen);
    held.get(B.id)!();
    await Promise.all([removingB, undoing]);

    expect(putIds()).toEqual([A.id]);
    expect(names(pantry)).toEqual(["Karotte", "Reis"]);
  });

  it("restores A even when the window ends while the undo waits behind B's removal", async () => {
    const pantry = usePantry();
    await pantry.load();
    await pantry.remove(A.id);
    const seen = pantry.lastRemoved.value!;
    holdIds.add(B.id);
    const removingB = pantry.remove(B.id);
    await vi.advanceTimersByTimeAsync(4900);

    const undoing = pantry.undoRemove(seen);
    await vi.advanceTimersByTimeAsync(600);
    held.get(B.id)!();
    await Promise.all([removingB, undoing]);

    expect(putIds()).toEqual([A.id]);
    expect(names(pantry)).toContain("Karotte");
    expect(names(pantry)).not.toContain("Tomate");
  });

  it("without a queued removal the given item is restored as before", async () => {
    const pantry = usePantry();
    await pantry.load();
    await pantry.remove(A.id);

    await pantry.undoRemove(pantry.lastRemoved.value!);

    expect(putIds()).toEqual([A.id]);
    expect(pantry.lastRemoved.value).toBeNull();
  });
});
