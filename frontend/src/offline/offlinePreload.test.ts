import { beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import { clearSession, resetSession, useSession } from "../account/useSession";
import { TOMATENREIS } from "../recipes/testData";
import {
  readPantry,
  readRecipes,
  registerOfflineCleanup,
  setOfflineStorage,
} from "./offlineCache";
import { preloadOfflineCopy } from "./offlinePreload";
import { memoryStorage, throwingStorage } from "./testStorage";

// #171: after login (and on app start with a valid session) the copy of archive and pantry
// is written in the background, without the user opening either page.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const PANTRY = [{ ingredientId: 1, name: "Tomate" }];
const ANNA = "anna@example.org";
const NOW = new Date("2026-12-11T09:00:00Z");

let storage: ReturnType<typeof memoryStorage>;

type Answers = { recipes: ApiResult<unknown>; pantry: ApiResult<unknown> };

function answer({ recipes, pantry }: Answers): void {
  requestMock.mockImplementation((async (_method: string, path: string) => {
    if (path === "/recipes") return recipes;
    if (path === "/pantry") return pantry;
    throw new Error(`unexpected request ${path}`);
  }) as unknown as typeof request);
}

const OK_RECIPES: ApiResult<unknown> = { ok: true, data: [TOMATENREIS] };
const OK_PANTRY: ApiResult<unknown> = { ok: true, data: PANTRY };
const UNAUTHENTICATED: ApiResult<unknown> = {
  ok: false,
  kind: "error",
  status: 401,
  error: { code: "UNAUTHENTICATED", fields: [] },
};
const SERVER_ERROR: ApiResult<unknown> = {
  ok: false,
  kind: "error",
  status: 500,
  error: { code: "INTERNAL", fields: [] },
};
const OFFLINE: ApiResult<unknown> = { ok: false, kind: "offline" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetSession();
  registerOfflineCleanup();
  requestMock.mockReset();
  storage = memoryStorage();
  setOfflineStorage(storage);
  useSession().email.value = ANNA;
  useSession().accountId.value = "41";
});

describe("#171 preloadOfflineCopy", () => {
  it("loads GET /recipes and GET /pantry and writes both copies", async () => {
    answer({ recipes: OK_RECIPES, pantry: OK_PANTRY });

    await preloadOfflineCopy();

    expect(requestMock).toHaveBeenCalledWith("get", "/recipes");
    expect(requestMock).toHaveBeenCalledWith("get", "/pantry");
    expect(readRecipes()?.data).toEqual([TOMATENREIS]);
    expect(readPantry()?.data).toEqual(PANTRY);
    expect(readRecipes()?.savedAt).toEqual(NOW);
  });

  it("binds the copies to the signed-in e-mail", async () => {
    answer({ recipes: OK_RECIPES, pantry: OK_PANTRY });

    await preloadOfflineCopy();

    for (const raw of storage.data.values()) {
      expect(JSON.parse(raw).owner).toBe(ANNA);
    }
    expect(storage.data.size).toBe(2);
    useSession().email.value = "ben@example.org";
    useSession().accountId.value = "42";
    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
  });

  it.each([
    ["401", UNAUTHENTICATED],
    ["500", SERVER_ERROR],
    ["offline", OFFLINE],
  ])("writes nothing when both requests fail (%s)", async (_name, failure) => {
    answer({ recipes: failure, pantry: failure });

    await expect(preloadOfflineCopy()).resolves.toBeUndefined();

    expect(storage.data.size).toBe(0);
  });

  it("writes only the copy whose request succeeded", async () => {
    answer({ recipes: SERVER_ERROR, pantry: OK_PANTRY });

    await preloadOfflineCopy();

    expect(readRecipes()).toBeNull();
    expect(readPantry()?.data).toEqual(PANTRY);
  });

  it("keeps an existing copy when the preload fails", async () => {
    answer({ recipes: OK_RECIPES, pantry: OK_PANTRY });
    await preloadOfflineCopy();
    answer({ recipes: OFFLINE, pantry: SERVER_ERROR });

    await preloadOfflineCopy();

    expect(readRecipes()?.data).toEqual([TOMATENREIS]);
    expect(readPantry()?.data).toEqual(PANTRY);
  });

  it("never rejects, even when the request throws", async () => {
    requestMock.mockRejectedValue(new Error("boom"));

    await expect(preloadOfflineCopy()).resolves.toBeUndefined();
    expect(storage.data.size).toBe(0);
  });

  it("never rejects when the storage is blocked", async () => {
    setOfflineStorage(throwingStorage());
    answer({ recipes: OK_RECIPES, pantry: OK_PANTRY });

    await expect(preloadOfflineCopy()).resolves.toBeUndefined();
  });

  it("writes nothing when the user signed out before the answers arrived", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    requestMock.mockImplementation((async (_m: string, path: string) => {
      await gate;
      return path === "/recipes" ? OK_RECIPES : OK_PANTRY;
    }) as unknown as typeof request);

    const running = preloadOfflineCopy();
    clearSession();
    release();
    await running;

    expect(storage.data.has("jausi.offline.v2.recipes")).toBe(false);
    expect(storage.data.has("jausi.offline.v2.pantry")).toBe(false);
  });
});
