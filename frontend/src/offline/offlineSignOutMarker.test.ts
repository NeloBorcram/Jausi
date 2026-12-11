import { beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import {
  recheckSignedOut,
  resetSession,
  useSession,
} from "../account/useSession";
import { TOMATENREIS } from "../recipes/testData";
import {
  lastOwner,
  readRecipes,
  registerOfflineCleanup,
  saveRecipes,
  setOfflineStorage,
} from "./offlineCache";
import { removeRecipeFromCopy, storeRecipeInCopy } from "./offlinePreload";
import { memoryStorage, throwingStorage } from "./testStorage";

// #173: signing out offline leaves a marker that makes the logout up for later; the copy,
// the known e-mail and single recipes of the copy follow the account.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);
const NOW = new Date("2026-12-11T09:00:00Z");
const ANNA = "anna@example.org";
const OK_SESSION = { ok: true, data: { email: ANNA } } as ApiResult<unknown>;
const OFFLINE = { ok: false, kind: "offline" } as ApiResult<unknown>;

let storage: ReturnType<typeof memoryStorage>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetSession();
  registerOfflineCleanup();
  requestMock.mockReset();
  storage = memoryStorage();
  setOfflineStorage(storage);
});

describe("logout marker", () => {
  it("an offline logout sets the marker, the next load sends the logout first", async () => {
    storage.setItem("jausi.logout.pending", "1");
    requestMock.mockResolvedValueOnce({ ok: true, data: undefined } as never);
    requestMock.mockResolvedValueOnce(OK_SESSION as never);

    await useSession().load();

    expect(requestMock.mock.calls[0]).toEqual(["delete", "/session"]);
    expect(storage.data.has("jausi.logout.pending")).toBe(false);
  });

  it("stays signed out and keeps the marker while the server cannot be reached", async () => {
    storage.setItem("jausi.logout.pending", "1");
    useSession().email.value = ANNA;
    requestMock.mockResolvedValueOnce(OFFLINE as never);

    const outcome = await useSession().load();

    expect(outcome).toEqual({ ok: false, kind: "offline" });
    expect(storage.data.has("jausi.logout.pending")).toBe(true);
    expect(useSession().email.value).toBeNull();
  });

  it("a blocked storage neither throws nor reports a pending logout", async () => {
    setOfflineStorage(throwingStorage());
    requestMock.mockResolvedValueOnce(OK_SESSION as never);

    await useSession().load();

    expect(requestMock).toHaveBeenCalledExactlyOnceWith("get", "/session");
    expect(useSession().email.value).toBe(ANNA);
  });
});

describe("recheck while signed out", () => {
  it("signs the tab in again when the server still knows the session", async () => {
    requestMock.mockResolvedValueOnce(OK_SESSION as never);

    await recheckSignedOut();

    expect(useSession().email.value).toBe(ANNA);
    expect(useSession().state.value).toBe("signedIn");
  });

  it("does nothing while a logout is still pending", async () => {
    storage.setItem("jausi.logout.pending", "1");

    await recheckSignedOut();

    expect(requestMock).not.toHaveBeenCalled();
    expect(useSession().email.value).toBeNull();
  });

  it("does nothing for a tab that is signed in", async () => {
    useSession().email.value = ANNA;
    useSession().state.value = "signedIn";

    await recheckSignedOut();

    expect(requestMock).not.toHaveBeenCalled();
  });
});

describe("owner of the copy", () => {
  it("is the owner stored with the copy, and none for an unreadable one", () => {
    expect(lastOwner()).toBeNull();
    storage.setItem("jausi.recipes", "{not json");
    expect(lastOwner()).toBeNull();
    useSession().email.value = ANNA;
    saveRecipes([TOMATENREIS], NOW);
    expect(lastOwner()).toBe(ANNA);
  });
});

describe("single recipes of the copy", () => {
  it("a saved recipe is put in at once and a deleted one is taken out", () => {
    useSession().email.value = ANNA;
    saveRecipes([], NOW);

    storeRecipeInCopy(TOMATENREIS);
    expect(readRecipes()?.data.map((r) => r.id)).toEqual([TOMATENREIS.id]);

    removeRecipeFromCopy(TOMATENREIS.id);
    expect(readRecipes()?.data).toEqual([]);
  });

  it("nothing is stored when there is no copy yet", () => {
    storeRecipeInCopy(TOMATENREIS);

    expect(readRecipes()).toBeNull();
  });
});
