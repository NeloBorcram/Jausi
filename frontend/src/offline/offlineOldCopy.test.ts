import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import { resetSession, useSession } from "../account/useSession";
import { loadRecipe } from "../recipes/loadRecipe";
import {
  readRecipes,
  setOfflineClock,
  setOfflineStorage,
} from "./offlineCache";
import { memoryStorage } from "./testStorage";

// Contract 0.7.0: recipes carry servings and preparationMinutes (null when not set). A local copy
// written before that has neither property; reading it must give null, not undefined.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const SAVED_AT = "2026-12-10T08:00:00.000Z";
let storage: ReturnType<typeof memoryStorage>;

beforeEach(() => {
  resetSession();
  useSession().email.value = "a@example.org";
  useSession().accountId.value = "41";
  storage = memoryStorage();
  setOfflineStorage(storage);
  setOfflineClock(() => new Date("2026-12-11T08:00:00Z"));
  // Copy as written by the app before the two fields existed.
  storage.data.set(
    "jausi.offline.v2.recipes",
    JSON.stringify({
      savedAt: SAVED_AT,
      owner: "a@example.org",
      accountId: "41",
      avatar: null,
      data: [
        {
          id: 7,
          name: "Tomatenreis",
          ingredients: [{ ingredientId: 1, name: "Tomate", quantity: null }],
          instructions: "Kochen.",
        },
        {
          id: 8,
          name: "Mit Werten",
          ingredients: [{ ingredientId: 1, name: "Tomate", quantity: null }],
          instructions: "Kochen.",
          servings: 4,
          preparationMinutes: 40,
        },
      ],
    }),
  );
});

afterEach(() => setOfflineClock(null));

describe("versioned local copy with older recipe data without servings and preparationMinutes", () => {
  it("is still readable and reads the missing values as null", () => {
    const copy = readRecipes();

    expect(copy).not.toBeNull();
    expect(copy!.data[0]).toMatchObject({
      id: 7,
      name: "Tomatenreis",
      servings: null,
      preparationMinutes: null,
    });
  });

  it("keeps values that are present", () => {
    expect(readRecipes()!.data[1]).toMatchObject({
      servings: 4,
      preparationMinutes: 40,
    });
  });

  it("gives null for a recipe opened offline from the old copy", async () => {
    vi.mocked(request).mockResolvedValue({
      ok: false,
      kind: "offline",
    } as never);

    const loaded = await loadRecipe(7);

    expect(loaded.data).toMatchObject({
      servings: null,
      preparationMinutes: null,
    });
  });
});
