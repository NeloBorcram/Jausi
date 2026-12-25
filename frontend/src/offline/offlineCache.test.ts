import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import {
  clearSession,
  onSignOut,
  resetSession,
  useSession,
} from "../account/useSession";
import { TOMATENREIS, EIERREIS } from "../recipes/testData";
import {
  clear,
  readPantry,
  readRecipes,
  registerOfflineCleanup,
  resetOfflineStorage,
  savePantry,
  saveRecipes,
  setOfflineStorage,
} from "./offlineCache";
import { memoryStorage, throwingStorage } from "./testStorage";

// US-30 (issue #20): the local copy of recipes and pantry, its storage and its removal.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const PANTRY = [
  { ingredientId: 108, name: "Reis" },
  { ingredientId: 1, name: "Tomate" },
];
const T1 = new Date("2026-12-03T08:15:00Z");
const T2 = new Date("2026-12-03T19:40:00Z");

let storage: ReturnType<typeof memoryStorage>;

// Fixed clock: the copies below are from 2026-12-03 and must stay younger than MAX_COPY_AGE_MS.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T09:00:00Z"));
  resetSession();
  useSession().email.value = "a@example.org";
  useSession().accountId.value = "41";
  requestMock.mockReset();
  storage = memoryStorage();
  setOfflineStorage(storage);
});

describe("US-30 the local copy", () => {
  it("AK 1: stores the archive with the time of the load and reads it back", () => {
    saveRecipes([TOMATENREIS, EIERREIS], T1);

    const copy = readRecipes();
    expect(copy?.data).toEqual([TOMATENREIS, EIERREIS]);
    expect(copy?.savedAt).toEqual(T1);
  });

  it("AK 1: stores the pantry with the time of the load and reads it back", () => {
    savePantry(PANTRY, T1);

    const copy = readPantry();
    expect(copy?.data).toEqual(PANTRY);
    expect(copy?.savedAt).toEqual(T1);
  });

  it("AK 1: archive and pantry are kept independently with their own time", () => {
    saveRecipes([TOMATENREIS], T1);
    savePantry(PANTRY, T2);

    expect(readRecipes()?.savedAt).toEqual(T1);
    expect(readPantry()?.savedAt).toEqual(T2);
  });

  it("AK 1: a newer successful load replaces data and time", () => {
    saveRecipes([TOMATENREIS], T1);
    saveRecipes([EIERREIS], T2);

    expect(readRecipes()?.data).toEqual([EIERREIS]);
    expect(readRecipes()?.savedAt).toEqual(T2);
  });

  it("AK 1: an empty pantry is a valid copy and differs from no copy", () => {
    savePantry([], T1);

    expect(readPantry()?.data).toEqual([]);
  });

  it("reads null while nothing has been stored", () => {
    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
  });

  it("clear() removes archive and pantry", () => {
    saveRecipes([TOMATENREIS], T1);
    savePantry(PANTRY, T1);

    clear();

    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
    expect(storage.data.size).toBe(0);
  });
});

describe("US-30 unusable storage never breaks the app", () => {
  it("without a storage, saving, reading and clearing do nothing and do not throw", () => {
    setOfflineStorage(null);

    expect(() => saveRecipes([TOMATENREIS], T1)).not.toThrow();
    expect(() => savePantry(PANTRY, T1)).not.toThrow();
    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
    expect(() => clear()).not.toThrow();
  });

  it("a storage that throws (blocked, full) is treated as no copy", () => {
    setOfflineStorage(throwingStorage());

    expect(() => saveRecipes([TOMATENREIS], T1)).not.toThrow();
    expect(() => savePantry(PANTRY, T1)).not.toThrow();
    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
    expect(() => clear()).not.toThrow();
  });

  it("corrupt JSON in the storage is ignored", () => {
    saveRecipes([TOMATENREIS], T1);
    savePantry(PANTRY, T1);
    for (const key of [...storage.data.keys()]) {
      storage.data.set(key, "{not json");
    }

    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
  });

  it("JSON of the wrong shape in the storage is ignored", () => {
    saveRecipes([TOMATENREIS], T1);
    savePantry(PANTRY, T1);
    for (const key of [...storage.data.keys()]) {
      storage.data.set(key, JSON.stringify({ unexpected: true }));
    }

    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
  });

  it("falls back to no storage when the environment has none", () => {
    resetOfflineStorage();

    expect(() => saveRecipes([TOMATENREIS], T1)).not.toThrow();
    expect(() => readRecipes()).not.toThrow();
  });
});

describe("US-30 AK 3 the copy is removed when the person is signed out", () => {
  beforeEach(() => {
    registerOfflineCleanup();
    saveRecipes([TOMATENREIS], T1);
    savePantry(PANTRY, T1);
  });

  it("clearSession() (expired session, 401, deleted account) removes the copy", () => {
    clearSession();

    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
  });

  it("logout removes the copy", async () => {
    requestMock.mockResolvedValueOnce({ ok: true, data: undefined } as never);

    await useSession().logout();

    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
  });

  it("logout answered with 401 (session already expired) removes the copy", async () => {
    const expired: ApiResult<never> = {
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "UNAUTHENTICATED", fields: [] },
    };
    requestMock.mockResolvedValueOnce(expired as never);

    await useSession().logout();

    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
  });

  it("a logout that fails because the server is unreachable still removes the copy", async () => {
    requestMock.mockResolvedValueOnce({ ok: false, kind: "offline" } as never);

    await useSession().logout();

    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
  });

  it("a broken storage does not stop the other sign-out handlers", () => {
    setOfflineStorage(throwingStorage());
    const other = vi.fn();
    onSignOut(other);

    expect(() => clearSession()).not.toThrow();
    expect(other).toHaveBeenCalledOnce();
  });
});

afterEach(() => {
  vi.useRealTimers();
});
