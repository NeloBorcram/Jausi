import { beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { request, type ApiResult } from "../api/client";
import {
  clearSession,
  confirmAccount,
  resetSession,
} from "../account/useSession";
import { loadPantry } from "../pantry/loadPantry";
import { usePantry } from "../pantry/usePantry";
import { loadRecipe } from "../recipes/loadRecipe";
import { useRecipeDetail } from "../recipes/useRecipeDetail";
import { useSession } from "../account/useSession";
import { listenForConnectionChanges } from "./offlineStatus";
import { TOMATENREIS, ok } from "../recipes/testData";
import { useArchiveMatching } from "../matching/useMatching";
import {
  readPantry,
  readRecipes,
  registerOfflineCleanup,
  savePantry,
  saveRecipes,
  setOfflineStorage,
} from "./offlineCache";
import { memoryStorage } from "./testStorage";

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);
const rice = { ingredientId: 108, name: "Reis", usedUp: false };
const tomato = { ingredientId: 1, name: "Tomate", usedUp: false };
function delayed<T>() {
  let resolve!: (value: ApiResult<T>) => void;
  const promise = new Promise<ApiResult<T>>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function switchAccount() {
  clearSession();
  confirmAccount("b@example.org", undefined, "42");
}
beforeEach(() => {
  resetSession();
  registerOfflineCleanup();
  setOfflineStorage(memoryStorage());
  confirmAccount("a@example.org", undefined, "41");
  requestMock.mockReset();
});
describe("private offline snapshot isolation across account switches", () => {
  it("discards a late successful pantry GET", async () => {
    const pending = delayed<(typeof rice)[]>();
    requestMock.mockReturnValueOnce(pending.promise as never);
    const load = loadPantry();
    switchAccount();
    pending.resolve(ok([rice]));
    expect((await load).failure).toMatchObject({
      kind: "error",
      error: { code: "UNAUTHENTICATED" },
    });
    expect(readPantry()).toBeNull();
  });
  it("does not return B's offline copy to A's failed request", async () => {
    const pending = delayed<(typeof rice)[]>();
    requestMock.mockReturnValueOnce(pending.promise as never);
    const load = loadPantry();
    switchAccount();
    savePantry([tomato], new Date());
    pending.resolve({ ok: false, kind: "offline" });
    expect((await load).data).toBeNull();
    expect(readPantry()?.data).toEqual([tomato]);
  });
  it("discards a late single recipe", async () => {
    const pending = delayed<typeof TOMATENREIS>();
    requestMock.mockReturnValueOnce(pending.promise as never);
    const load = loadRecipe(7);
    switchAccount();
    pending.resolve(ok(TOMATENREIS));
    expect((await load).data).toBeNull();
  });
  it("discards a late archive and pantry response", async () => {
    const recipes = delayed<(typeof TOMATENREIS)[]>();
    const pantry = delayed<(typeof rice)[]>();
    requestMock.mockImplementation(((_method: string, path: string) =>
      path === "/recipes" ? recipes.promise : pantry.promise) as never);
    const scope = effectScope();
    const matching = scope.run(() => useArchiveMatching())!;
    const load = matching.load();
    switchAccount();
    recipes.resolve(ok([TOMATENREIS]));
    pantry.resolve(ok([rice]));
    await load;
    expect(matching.items.value).toEqual([]);
    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
    scope.stop();
  });
  it("does not dispatch another account's queued write", async () => {
    const scope = effectScope();
    const pantry = scope.run(() => usePantry())!;
    requestMock.mockResolvedValueOnce(ok([]) as never);
    await pantry.load();
    const pending = delayed<typeof rice>();
    requestMock.mockReturnValue(pending.promise as never);
    const adding = pantry.add({ id: 108, name: "Reis" });
    const queued = pantry.add({ id: 1, name: "Tomate" });
    await Promise.resolve();
    switchAccount();
    pending.resolve(ok(rice));
    await Promise.all([adding, queued]);
    expect(
      requestMock.mock.calls.filter(([method]) => method === "put"),
    ).toHaveLength(1);
    expect(pantry.items.value).toEqual([]);
    expect(readPantry()).toBeNull();
    scope.stop();
  });
  it("clears mounted private lists synchronously", async () => {
    requestMock.mockImplementation((async (_method: string, path: string) =>
      path === "/recipes" ? ok([TOMATENREIS]) : ok([rice])) as never);
    const scope = effectScope();
    const pantry = scope.run(() => usePantry())!;
    const archive = scope.run(() => useArchiveMatching())!;
    await Promise.all([pantry.load(), archive.load()]);
    expect(pantry.items.value).toHaveLength(1);
    expect(archive.items.value).toHaveLength(1);
    switchAccount();
    expect(pantry.items.value).toEqual([]);
    expect(archive.items.value).toEqual([]);
    scope.stop();
  });
});

describe("late deletion and logout reconnect", () => {
  it("does not delete another account's cached recipe after delayed success", async () => {
    const scope = effectScope();
    const detail = scope.run(() => useRecipeDetail(TOMATENREIS.id))!;
    const pending = delayed<undefined>();
    requestMock.mockReturnValueOnce(pending.promise as never);
    detail.askDelete();
    const deletion = detail.confirmDelete();
    switchAccount();
    saveRecipes([TOMATENREIS], new Date());
    pending.resolve(ok(undefined));
    expect(await deletion).toBe(false);
    expect(readRecipes()?.data).toEqual([TOMATENREIS]);
    scope.stop();
  });
  it("reconnect retries pending server logout before other requests", async () => {
    const target = new EventTarget();
    const stop = listenForConnectionChanges(target);
    try {
      vi.stubGlobal("navigator", { onLine: false });
      await useSession().logout();
      requestMock.mockReset();
      vi.stubGlobal("navigator", { onLine: true });
      requestMock.mockResolvedValue(ok(undefined) as never);
      target.dispatchEvent(new Event("online"));
      await vi.waitFor(() =>
        expect(requestMock.mock.calls[0]?.slice(0, 2)).toEqual([
          "delete",
          "/session",
        ]),
      );
      expect(useSession().state.value).toBe("signedOut");
    } finally {
      stop();
      vi.unstubAllGlobals();
    }
  });
});
