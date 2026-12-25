import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import {
  resetSession,
  useSession,
  type AccountOutcome,
} from "../account/useSession";
import { TOMATENREIS } from "../recipes/testData";
import {
  listenForSignOutInOtherTabs,
  readPantry,
  readRecipes,
  registerOfflineCleanup,
  savePantry,
  saveRecipes,
  setOfflineStorage,
} from "./offlineCache";
import { memoryStorage } from "./testStorage";

// US-30 audit: the copy belongs to its owner, other tabs sign this tab out,
// logout without network still removes the copy.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const PANTRY = [{ ingredientId: 1, name: "Tomate" }];
const T1 = new Date("2026-12-03T08:15:00Z");
const ANNA = "anna@example.org";
const BEN = "ben@example.org";

let storage: ReturnType<typeof memoryStorage>;

// Fixed clock: the copies below are from 2026-12-03 and must stay younger than MAX_COPY_AGE_MS.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T09:00:00Z"));
  resetSession();
  registerOfflineCleanup();
  requestMock.mockReset();
  storage = memoryStorage();
  setOfflineStorage(storage);
});

describe("US-30 the copy is bound to its owner", () => {
  it("does not return a copy saved by another signed-in e-mail, and removes it", () => {
    const session = useSession();
    session.email.value = ANNA;
    session.accountId.value = "41";
    saveRecipes([TOMATENREIS], T1);
    savePantry(PANTRY, T1);

    session.email.value = BEN;
    session.accountId.value = "42";

    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it("returns the copy to its owner", () => {
    const session = useSession();
    session.email.value = ANNA;
    session.accountId.value = "41";
    saveRecipes([TOMATENREIS], T1);

    expect(readRecipes()?.data).toEqual([TOMATENREIS]);
  });

  it("still reads the copy while the signed-in e-mail is not known yet (offline reload)", () => {
    const session = useSession();
    session.email.value = ANNA;
    session.accountId.value = "41";
    saveRecipes([TOMATENREIS], T1);

    session.email.value = null;

    expect(readRecipes()?.data).toEqual([TOMATENREIS]);
  });

  it("does not write a copy while nobody is signed in (late GET after logout)", () => {
    saveRecipes([TOMATENREIS], T1);
    savePantry(PANTRY, T1);

    expect(storage.data.size).toBe(0);
  });
});

describe("US-30 other tabs", () => {
  function tab(): EventTarget {
    const target = new EventTarget();
    listenForSignOutInOtherTabs(target);
    return target;
  }

  function storageEvent(key: string | null, newValue: string | null): Event {
    return Object.assign(new Event("storage"), { key, newValue });
  }

  function signedInWithCopy() {
    const session = useSession();
    session.email.value = ANNA;
    session.accountId.value = "41";
    saveRecipes([TOMATENREIS], T1);
    return session;
  }

  it("signs this tab out when another tab clears the whole storage", () => {
    const session = signedInWithCopy();
    const target = tab();

    target.dispatchEvent(storageEvent(null, null));

    expect(session.email.value).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it("stays signed in when another tab only writes a copy or an unrelated key", () => {
    const session = signedInWithCopy();
    const target = tab();

    target.dispatchEvent(storageEvent("jausi.offline.v2.recipes", "{}"));
    target.dispatchEvent(storageEvent("something.else", null));

    expect(session.email.value).toBe(ANNA);
    expect(readRecipes()).not.toBeNull();
  });
});

describe("US-30 logout without network", () => {
  it("clears the local copy and the signed-in state and reports offline", async () => {
    const session = useSession();
    session.email.value = ANNA;
    session.accountId.value = "41";
    saveRecipes([TOMATENREIS], T1);
    savePantry(PANTRY, T1);
    requestMock.mockResolvedValueOnce({
      ok: false,
      kind: "offline",
    } as ApiResult<never> as never);

    const outcome: AccountOutcome = await session.logout();

    expect(outcome).toEqual({ ok: false, kind: "offline" });
    expect(session.email.value).toBeNull();
    expect(storage.data.has("jausi.offline.v2.recipes")).toBe(false);
    expect(storage.data.has("jausi.offline.v2.pantry")).toBe(false);
    expect(storage.data.has("jausi.logout.pending")).toBe(true);
  });
});

afterEach(() => {
  vi.useRealTimers();
});
