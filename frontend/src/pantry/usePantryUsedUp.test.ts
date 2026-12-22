import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import { idOf } from "./testPantry";
import { usePantry, type PantryItem } from "./usePantry";

// US-03 AK 3: ticking an ingredient off keeps it in the list as used up; ticking it on
// again makes it present. Both can be undone.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);
const REIS: PantryItem = { ingredientId: 108, name: "Reis" };
const TOMATE: PantryItem = { ingredientId: 1, name: "Tomate" };
const TOMATE_USED: PantryItem = { ...TOMATE, usedUp: true };
const offline: ApiResult<never> = { ok: false, kind: "offline" };

let stored: PantryItem[];
let failNext: ApiResult<never> | null;
/** The change reaches the server, but its answer is lost. */
let loseAnswer: boolean;

beforeEach(() => {
  vi.useFakeTimers();
  stored = [REIS, TOMATE];
  failNext = null;
  loseAnswer = false;
  requestMock.mockReset();
  requestMock.mockImplementation((async (
    method: string,
    path: string,
    options?: unknown,
  ) => {
    if (failNext) {
      const failure = failNext;
      failNext = null;
      return failure;
    }
    if (method === "get") return { ok: true, data: [...stored] };
    const id = idOf(options);
    if (method === "delete") {
      stored = stored.filter((i) => i.ingredientId !== id);
      return { ok: true, data: undefined };
    }
    const { ingredientId, name } = [REIS, TOMATE].find(
      (i) => i.ingredientId === id,
    )!;
    const saved = path.endsWith("/used-up")
      ? { ingredientId, name, usedUp: true }
      : { ingredientId, name };
    stored = [...stored.filter((i) => i.ingredientId !== id), saved].sort(
      (a, b) => a.name.localeCompare(b.name),
    );
    if (loseAnswer) {
      loseAnswer = false;
      return offline;
    }
    return { ok: true, data: saved };
  }) as never);
});
afterEach(() => vi.useRealTimers());

async function loadedPantry() {
  const pantry = usePantry();
  await pantry.load();
  return pantry;
}

describe("pantry: used up (US-03 AK 3)", () => {
  it("AK 3: a used-up ingredient stays at its place and is marked", async () => {
    const pantry = await loadedPantry();
    await pantry.useUp(TOMATE.ingredientId);
    expect(pantry.items.value).toEqual([REIS, TOMATE_USED]);
    expect(stored).toEqual([REIS, TOMATE_USED]);
  });

  it("AK 3: ticking it on again makes it present", async () => {
    stored = [REIS, TOMATE_USED];
    const pantry = await loadedPantry();
    await pantry.putBack(TOMATE.ingredientId);
    expect(pantry.items.value).toEqual([REIS, TOMATE]);
    expect(pantry.undoOffer.value).toEqual({ kind: "back", item: TOMATE_USED });
  });

  it("AK 3: adding a used-up ingredient by name makes it present, once", async () => {
    stored = [REIS, TOMATE_USED];
    const pantry = await loadedPantry();
    await pantry.add({ id: TOMATE.ingredientId, name: TOMATE.name });
    expect(pantry.items.value).toEqual([REIS, TOMATE]);
  });

  it("undo of a tick restores the state before and closes the offer", async () => {
    const pantry = await loadedPantry();
    await pantry.useUp(TOMATE.ingredientId);
    expect(pantry.undoOffer.value).toEqual({ kind: "usedUp", item: TOMATE });
    await pantry.undo();
    expect(stored).toEqual([REIS, TOMATE]);
    expect(pantry.undoOffer.value).toBeNull();
  });

  it("undo of removing a used-up ingredient brings it back as used up", async () => {
    stored = [REIS, TOMATE_USED];
    const pantry = await loadedPantry();
    await pantry.remove(TOMATE.ingredientId);
    expect(pantry.items.value).toEqual([REIS]);
    await pantry.undo();
    expect(pantry.items.value).toEqual([REIS, TOMATE_USED]);
  });

  it("offline nothing changes and the failed tick is named", async () => {
    const pantry = await loadedPantry();
    failNext = offline;
    await pantry.useUp(TOMATE.ingredientId);
    expect(pantry.items.value).toEqual([REIS, TOMATE]);
    expect(pantry.undoOffer.value).toBeNull();
    expect(pantry.unsent.value).toMatchObject({
      action: "change",
      ingredientId: TOMATE.ingredientId,
    });
  });

  it("a lost answer: the reload shows the tick took effect and drops the message", async () => {
    const pantry = await loadedPantry();
    loseAnswer = true;
    await pantry.useUp(TOMATE.ingredientId);
    expect(pantry.unsent.value).not.toBeNull();
    await pantry.load();
    expect(pantry.items.value).toEqual([REIS, TOMATE_USED]);
    expect(pantry.unsent.value).toBeNull();
  });
});
