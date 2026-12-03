import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import {
  readPantry,
  resetOfflineStorage,
  setOfflineStorage,
} from "../offline/offlineCache";
import { memoryStorage } from "../offline/testStorage";
import { usePantry, type PantryItem } from "./usePantry";

// Review leftover: after a failed initial GET /pantry, a successful add must reload the whole pantry.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const REIS: PantryItem = { ingredientId: 108, name: "Reis" };
const TOMATE: PantryItem = { ingredientId: 1, name: "Tomate" };
const PAPRIKA: PantryItem = { ingredientId: 188, name: "Paprikapulver" };

let getCalls: number;

beforeEach(() => {
  getCalls = 0;
  setOfflineStorage(memoryStorage());
  requestMock.mockReset();
  requestMock.mockImplementation((async (method: string, path: string) => {
    if (method === "get" && path === "/pantry") {
      getCalls += 1;
      if (getCalls === 1) {
        return {
          ok: false,
          kind: "error",
          status: 500,
          error: { code: "UNKNOWN", fields: [] },
        };
      }
      return { ok: true, data: [PAPRIKA, REIS, TOMATE] };
    }
    if (method === "put" && path === "/pantry/{ingredientId}") {
      return { ok: true, data: PAPRIKA };
    }
    throw new Error(`unexpected request ${method} ${path}`);
  }) as never);
});
afterEach(() => resetOfflineStorage());

describe("pantry: reload after a failed first load", () => {
  it("a successful add reloads GET /pantry and shows the whole pantry", async () => {
    const pantry = usePantry();
    await pantry.load();
    expect(pantry.loaded.value).toBe(false);

    await pantry.add({ id: PAPRIKA.ingredientId, name: PAPRIKA.name });

    expect(getCalls).toBe(2);
    expect(pantry.loaded.value).toBe(true);
    expect(pantry.items.value.map((i) => i.name)).toEqual([
      "Paprikapulver",
      "Reis",
      "Tomate",
    ]);
    expect(pantry.failure.value).toBeNull();
  });

  it("the local copy then holds the reloaded full list", async () => {
    const pantry = usePantry();
    await pantry.load();

    await pantry.add({ id: PAPRIKA.ingredientId, name: PAPRIKA.name });

    expect(readPantry()?.data.map((i) => i.name)).toEqual([
      "Paprikapulver",
      "Reis",
      "Tomate",
    ]);
  });
});
