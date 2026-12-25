import { beforeEach, describe, expect, it } from "vitest";
import {
  clearSession,
  confirmAccount,
  resetSession,
  useSession,
} from "../account/useSession";
import { TOMATENREIS } from "../recipes/testData";
import {
  readRecipes,
  saveRecipes,
  setOfflineStorage,
  setOfflineClock,
  registerOfflineCleanup,
} from "./offlineCache";
import { memoryStorage } from "./testStorage";

let storage: ReturnType<typeof memoryStorage>;
const now = new Date("2026-12-25T10:00:00Z");
beforeEach(() => {
  resetSession();
  storage = memoryStorage();
  setOfflineStorage(storage);
  setOfflineClock(() => now);
  registerOfflineCleanup();
});

describe("AUTH-04/06 stable offline identity", () => {
  it("does not cache a response without a stable account identity", () => {
    confirmAccount("same@example.org");
    saveRecipes([TOMATENREIS], now);
    expect(readRecipes()).toBeNull();
  });

  it("keeps the copy when only the verified email changes", () => {
    confirmAccount("before@example.org", null, "41");
    saveRecipes([TOMATENREIS], now);
    confirmAccount("after@example.org", null, "41");
    expect(readRecipes()?.data).toEqual([TOMATENREIS]);
  });

  it("never transfers a copy when the same email belongs to a different account", () => {
    confirmAccount("same@example.org", null, "41");
    saveRecipes([TOMATENREIS], now);
    confirmAccount("same@example.org", null, "42");
    expect(readRecipes()).toBeNull();
  });

  it("drops email-only copies from older clients instead of adopting them", () => {
    storage.setItem(
      "jausi.offline.recipes",
      JSON.stringify({
        owner: "same@example.org",
        savedAt: now.toISOString(),
        data: [TOMATENREIS],
      }),
    );
    confirmAccount("same@example.org", null, "41");
    expect(readRecipes()).toBeNull();
    expect(storage.getItem("jausi.offline.recipes")).toBeNull();
  });

  it("clears the stable identity on logout", () => {
    confirmAccount("same@example.org", null, "41");
    saveRecipes([TOMATENREIS], now);
    clearSession();
    expect(useSession().accountId.value).toBeNull();
    expect(readRecipes()).toBeNull();
  });

  it("rejects invalid decimal identifiers", () => {
    for (const id of ["0", "-1", "1e3", " 41", "41 ", "x", "9".repeat(20)]) {
      confirmAccount("same@example.org", null, id);
      expect(useSession().accountId.value).toBeNull();
    }
  });
});
