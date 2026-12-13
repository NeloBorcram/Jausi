import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetSession, useSession } from "../account/useSession";
import { request, type ApiResult } from "../api/client";
import { errorText, i18n } from "../i18n";
import {
  readPantry,
  resetOfflineStorage,
  savePantry,
  setOfflineStorage,
} from "../offline/offlineCache";
import { memoryStorage } from "../offline/testStorage";
import { idOf } from "./testPantry";
import { usePantry, type PantryItem } from "./usePantry";

// US-01, US-02, US-03 (issues #1, #2, #3): pantry page logic against a mocked API client.
// A small fake server keeps the tests independent of how often the composable reloads.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const PAPRIKA = { id: 188, name: "Paprikapulver" };
const REIS = { id: 108, name: "Reis" };
const TOMATE = { id: 1, name: "Tomate" };

type Ingredient = { id: number; name: string };

const item = (i: Ingredient): PantryItem => ({
  ingredientId: i.id,
  name: i.name,
});

/** Server state: what GET /pantry returns, kept alphabetical like the API does. */
let stored: Ingredient[];
let failNext: ApiResult<never> | null;

const offline: ApiResult<never> = { ok: false, kind: "offline" };
const serverError: ApiResult<never> = {
  ok: false,
  kind: "error",
  status: 500,
  error: { code: "UNKNOWN", fields: [] },
};
const notFound: ApiResult<never> = {
  ok: false,
  kind: "error",
  status: 404,
  error: { code: "NOT_FOUND", fields: [] },
};

function calls(method: string): unknown[][] {
  return requestMock.mock.calls.filter((call) => call[0] === method);
}

beforeEach(() => {
  stored = [];
  failNext = null;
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
    if (method === "get" && path === "/pantry") {
      return { ok: true, data: stored.map(item) };
    }
    if (method === "put" && path === "/pantry/{ingredientId}") {
      const id = idOf(options);
      const known = [PAPRIKA, REIS, TOMATE].find((i) => i.id === id)!;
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

describe("pantry: showing (US-02)", () => {
  it("AK 1: shows exactly the items of GET /pantry in the API's alphabetical order", async () => {
    stored = [REIS, TOMATE];
    const pantry = usePantry();

    await pantry.load();

    expect(requestMock).toHaveBeenCalledWith("get", "/pantry");
    expect(pantry.items.value.map((i) => i.name)).toEqual(["Reis", "Tomate"]);
    expect(pantry.items.value[0]).toEqual({ ingredientId: 108, name: "Reis" });
    expect(pantry.loaded.value).toBe(true);
    expect(pantry.isEmpty.value).toBe(false);
    expect(pantry.failure.value).toBeNull();
  });

  it("AK 2: an empty pantry sets the empty-state flag", async () => {
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.items.value).toEqual([]);
    expect(pantry.loaded.value).toBe(true);
    expect(pantry.isEmpty.value).toBe(true);
  });

  it("AK 2: the empty-state hint reads 'Noch keine Zutaten im Vorrat'", () => {
    expect(i18n.global.te("pantry.empty")).toBe(true);
    expect(i18n.global.t("pantry.empty")).toBe("Noch keine Zutaten im Vorrat");
  });

  it("is not 'empty' before the list has been loaded", () => {
    const pantry = usePantry();

    expect(pantry.loaded.value).toBe(false);
    expect(pantry.isEmpty.value).toBe(false);
  });

  it("offline: reports the failure, is not 'empty' and keeps the last known items", async () => {
    stored = [REIS];
    const pantry = usePantry();
    await pantry.load();
    failNext = offline;

    await pantry.load();

    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(errorText(pantry.failure.value!)).toBe("Offline");
    expect(pantry.items.value.map((i) => i.name)).toEqual(["Reis"]);
    expect(pantry.isEmpty.value).toBe(false);
  });

  it("first load fails: failure is set and the hint for an empty pantry is not shown", async () => {
    failNext = serverError;
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.failure.value).toMatchObject({
      kind: "error",
      error: { code: "UNKNOWN" },
    });
    expect(pantry.loaded.value).toBe(false);
    expect(pantry.isEmpty.value).toBe(false);
  });

  it("clears the failure after the next successful load", async () => {
    stored = [REIS];
    const pantry = usePantry();
    failNext = offline;
    await pantry.load();

    await pantry.load();

    expect(pantry.failure.value).toBeNull();
    expect(pantry.items.value.map((i) => i.name)).toEqual(["Reis"]);
  });
});

describe("pantry: adding (US-01)", () => {
  it("AK 1: adds with PUT /pantry/{ingredientId} and shows the item", async () => {
    const pantry = usePantry();
    await pantry.load();

    await pantry.add(REIS);

    expect(requestMock).toHaveBeenCalledWith("put", "/pantry/{ingredientId}", {
      params: { ingredientId: 108 },
    });
    expect(pantry.items.value).toEqual([{ ingredientId: 108, name: "Reis" }]);
    expect(pantry.isEmpty.value).toBe(false);
    expect(pantry.failure.value).toBeNull();
  });

  it("AK 1: sorts the added item in the language of the interface", async () => {
    i18n.global.locale.value = "en";
    const compare = vi.spyOn(String.prototype, "localeCompare");
    try {
      stored = [REIS];
      const pantry = usePantry();
      await pantry.load();

      await pantry.add(TOMATE);

      // The fake server sorts without a language; only the pantry passes one.
      const languages = compare.mock.calls.map((call) => call[1]);
      expect(languages).toContain("en");
      expect(languages).not.toContain("de");
    } finally {
      compare.mockRestore();
      i18n.global.locale.value = "de";
    }
  });

  it("AK 1: keeps the list alphabetical when adding", async () => {
    stored = [REIS, TOMATE];
    const pantry = usePantry();
    await pantry.load();

    await pantry.add(PAPRIKA);

    expect(pantry.items.value.map((i) => i.name)).toEqual([
      "Paprikapulver",
      "Reis",
      "Tomate",
    ]);
  });

  it("AK 2: adding an ingredient that is already there shows it exactly once", async () => {
    stored = [REIS];
    const pantry = usePantry();
    await pantry.load();

    await pantry.add(REIS);
    await pantry.add(REIS);

    expect(pantry.items.value.map((i) => i.name)).toEqual(["Reis"]);
  });

  it("AK 3: nothing needs saving; a fresh start loads the added item from the API", async () => {
    const before = usePantry();
    await before.load();
    await before.add(REIS);
    expect(calls("put")).toHaveLength(1);

    const afterRestart = usePantry();
    await afterRestart.load();

    expect(afterRestart.items.value.map((i) => i.name)).toEqual(["Reis"]);
  });

  it("offline: the item is not shown as added and the failure is reported", async () => {
    const pantry = usePantry();
    await pantry.load();
    failNext = offline;

    await pantry.add(REIS);

    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(pantry.items.value).toEqual([]);
    expect(pantry.isEmpty.value).toBe(true);
  });

  it("error NOT_FOUND: reports the API error code and shows nothing", async () => {
    const pantry = usePantry();
    await pantry.load();
    failNext = notFound;

    await pantry.add({ id: 999999, name: "Nichts" });

    expect(pantry.failure.value).toMatchObject({
      kind: "error",
      error: { code: "NOT_FOUND" },
    });
    expect(errorText(pantry.failure.value!)).toBe(
      i18n.global.t("errors.code.NOT_FOUND"),
    );
    expect(pantry.items.value).toEqual([]);
  });

  it("clears an earlier failure when the next add succeeds", async () => {
    const pantry = usePantry();
    await pantry.load();
    failNext = offline;
    await pantry.add(REIS);

    await pantry.add(REIS);

    expect(pantry.failure.value).toBeNull();
    expect(pantry.items.value.map((i) => i.name)).toEqual(["Reis"]);
  });
});

describe("pantry: removing (US-03)", () => {
  it("AK 1: removes with DELETE /pantry/{ingredientId}; other items stay", async () => {
    stored = [REIS, TOMATE];
    const pantry = usePantry();
    await pantry.load();

    await pantry.remove(1);

    expect(requestMock).toHaveBeenCalledWith(
      "delete",
      "/pantry/{ingredientId}",
      { params: { ingredientId: 1 } },
    );
    expect(pantry.items.value.map((i) => i.name)).toEqual(["Reis"]);
    expect(pantry.failure.value).toBeNull();
  });

  it("AK 2: happens immediately, without any confirmation dialog", async () => {
    const confirmDialog = vi.fn(() => true);
    vi.stubGlobal("confirm", confirmDialog);
    try {
      stored = [TOMATE];
      const pantry = usePantry();
      await pantry.load();

      await pantry.remove(1);

      expect(confirmDialog).not.toHaveBeenCalled();
      expect(calls("delete")).toHaveLength(1);
      expect(pantry.items.value).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("removing the last item switches to the empty state", async () => {
    stored = [TOMATE];
    const pantry = usePantry();
    await pantry.load();

    await pantry.remove(1);

    expect(pantry.isEmpty.value).toBe(true);
  });

  it("offline: the item stays in the list and the failure is reported", async () => {
    stored = [REIS];
    const pantry = usePantry();
    await pantry.load();
    failNext = offline;

    await pantry.remove(108);

    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(pantry.items.value.map((i) => i.name)).toEqual(["Reis"]);
    expect(pantry.isEmpty.value).toBe(false);
  });

  it("removing sends nothing but the delete (recipes are not touched)", async () => {
    stored = [TOMATE];
    const pantry = usePantry();
    await pantry.load();
    requestMock.mockClear();

    await pantry.remove(1);

    const paths = requestMock.mock.calls.map((call) => call[1]);
    expect(paths.every((path) => String(path).startsWith("/pantry"))).toBe(
      true,
    );
  });
});

describe("pantry: local copy after a failed load (US-30)", () => {
  beforeEach(() => {
    resetSession();
    useSession().email.value = "a@example.org";
    setOfflineStorage(memoryStorage());
  });
  afterEach(() => resetOfflineStorage());

  it("adding after a failed GET /pantry does not store the single item as the whole pantry", async () => {
    stored = [REIS, TOMATE];
    savePantry([item(REIS), item(TOMATE)], new Date());
    const pantry = usePantry();
    failNext = serverError;
    await pantry.load();

    await pantry.add(PAPRIKA);

    expect(readPantry()?.data.map((i) => i.name)).toEqual(
      expect.arrayContaining(["Reis", "Tomate"]),
    );
  });
});
