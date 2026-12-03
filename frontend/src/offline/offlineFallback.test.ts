import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import { clearSession, resetSession, useSession } from "../account/useSession";
import { errorText, i18n } from "../i18n";
import { useArchiveMatching, useRecipeMatching } from "../matching/useMatching";
import { usePantry } from "../pantry/usePantry";
import { EIERREIS, TOMATENREIS, apiError, ok } from "../recipes/testData";
import { useRecipeArchive } from "../recipes/useRecipeArchive";
import { useRecipeDetail } from "../recipes/useRecipeDetail";
import { useRecipeForm } from "../recipes/useRecipeForm";
import {
  readPantry,
  readRecipes,
  registerOfflineCleanup,
  setOfflineStorage,
} from "./offlineCache";
import { memoryStorage, throwingStorage } from "./testStorage";

// US-30 (issue #20): reading recipes, pantry and matching from the local copy,
// against a mocked API client that can be switched offline.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const REIS = { ingredientId: 108, name: "Reis" };
const TOMATE = { ingredientId: 1, name: "Tomate" };
const LOAD_TIME = new Date("2026-12-03T08:15:00Z");
const LATER = new Date("2026-12-03T21:00:00Z");

const offline: ApiResult<never> = { ok: false, kind: "offline" };

type Server = {
  online: boolean;
  recipes: (typeof TOMATENREIS)[];
  pantry: { ingredientId: number; name: string }[];
};
let server: Server;
let storage: ReturnType<typeof memoryStorage>;

function writeCalls(): unknown[][] {
  return requestMock.mock.calls.filter((call) => call[0] !== "get");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(LOAD_TIME);
  resetSession();
  useSession().email.value = "a@example.org";
  registerOfflineCleanup();
  storage = memoryStorage();
  setOfflineStorage(storage);
  server = { online: true, recipes: [], pantry: [] };
  requestMock.mockReset();
  requestMock.mockImplementation((async (
    method: string,
    path: string,
    opts?: { params?: { id: number } },
  ) => {
    if (!server.online) return offline;
    if (method !== "get") return ok(undefined);
    if (path === "/recipes") return ok(server.recipes);
    if (path === "/recipes/{id}") {
      const found = server.recipes.find((r) => r.id === opts?.params?.id);
      return found ? ok(found) : apiError(404, "NOT_FOUND");
    }
    if (path === "/pantry") return ok(server.pantry);
    throw new Error(`unexpected request ${path}`);
  }) as never);
});

afterEach(() => {
  vi.useRealTimers();
});

/** Connection drops later: the clock moves on, the server is unreachable. */
function goOffline(): void {
  server.online = false;
  vi.setSystemTime(LATER);
}

describe("US-30 AK 1 pantry offline", () => {
  beforeEach(() => {
    server.pantry = [REIS, TOMATE];
  });

  it("shows the pantry of the last connection and the time of that load", async () => {
    await usePantry().load();
    goOffline();
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.items.value).toEqual([REIS, TOMATE]);
    expect(pantry.loaded.value).toBe(true);
    expect(pantry.failure.value).toBeNull();
    expect(pantry.offlineSince.value).toEqual(LOAD_TIME);
  });

  it("an empty pantry of the last connection is shown as empty, not as an error", async () => {
    server.pantry = [];
    await usePantry().load();
    goOffline();
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.isEmpty.value).toBe(true);
    expect(pantry.failure.value).toBeNull();
    expect(pantry.offlineSince.value).toEqual(LOAD_TIME);
  });

  it("offlineSince is null while the data is live", async () => {
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.offlineSince.value).toBeNull();
  });

  it("a successful load refreshes the copy and its time", async () => {
    await usePantry().load();
    vi.setSystemTime(LATER);
    server.pantry = [REIS];
    await usePantry().load();

    expect(readPantry()?.data).toEqual([REIS]);
    expect(readPantry()?.savedAt).toEqual(LATER);
  });

  it("when back online, the same instance shows live data again", async () => {
    const pantry = usePantry();
    await pantry.load();
    goOffline();
    await pantry.load();
    server.online = true;
    server.pantry = [REIS];

    await pantry.load();

    expect(pantry.items.value).toEqual([REIS]);
    expect(pantry.offlineSince.value).toBeNull();
  });

  it("no copy yet: the offline failure stays as before", async () => {
    goOffline();
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.loaded.value).toBe(false);
    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(pantry.offlineSince.value).toBeNull();
  });

  it("a server error is not answered from the copy", async () => {
    await usePantry().load();
    requestMock.mockResolvedValueOnce(apiError(500, "UNKNOWN") as never);
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.items.value).toEqual([]);
    expect(pantry.failure.value?.kind).toBe("error");
    expect(pantry.offlineSince.value).toBeNull();
  });

  it("works without any storage: offline then fails as before", async () => {
    setOfflineStorage(throwingStorage());
    const live = usePantry();
    await live.load();
    expect(live.items.value).toEqual([REIS, TOMATE]);
    goOffline();
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.failure.value).toEqual({ kind: "offline" });
  });

  it("corrupt JSON in the storage counts as no copy", async () => {
    await usePantry().load();
    for (const key of [...storage.data.keys()]) storage.data.set(key, "{oops");
    goOffline();
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(pantry.items.value).toEqual([]);
  });
});

describe("US-30 AK 1 archive offline", () => {
  beforeEach(() => {
    server.recipes = [EIERREIS, TOMATENREIS];
  });

  it("shows the archive of the last connection and the time of that load", async () => {
    await useRecipeArchive().load();
    goOffline();
    const archive = useRecipeArchive();

    await archive.load();

    expect(archive.recipes.value).toEqual([EIERREIS, TOMATENREIS]);
    expect(archive.isEmpty.value).toBe(false);
    expect(archive.failure.value).toBeNull();
    expect(archive.loading.value).toBe(false);
    expect(archive.offlineSince.value).toEqual(LOAD_TIME);
  });

  it("an empty archive of the last connection is shown as empty", async () => {
    server.recipes = [];
    await useRecipeArchive().load();
    goOffline();
    const archive = useRecipeArchive();

    await archive.load();

    expect(archive.isEmpty.value).toBe(true);
    expect(archive.failure.value).toBeNull();
  });

  it("a successful load refreshes the copy", async () => {
    await useRecipeArchive().load();
    vi.setSystemTime(LATER);
    server.recipes = [TOMATENREIS];
    await useRecipeArchive().load();

    expect(readRecipes()?.data).toEqual([TOMATENREIS]);
    expect(readRecipes()?.savedAt).toEqual(LATER);
  });

  it("offlineSince is null while the data is live", async () => {
    const archive = useRecipeArchive();

    await archive.load();

    expect(archive.offlineSince.value).toBeNull();
  });

  it("no copy yet: the offline failure stays as before", async () => {
    goOffline();
    const archive = useRecipeArchive();

    await archive.load();

    expect(archive.failure.value).toEqual({ kind: "offline" });
    expect(archive.offlineSince.value).toBeNull();
  });

  it("works without any storage: offline then fails as before", async () => {
    setOfflineStorage(null);
    await useRecipeArchive().load();
    goOffline();
    const archive = useRecipeArchive();

    await archive.load();

    expect(archive.failure.value).toEqual({ kind: "offline" });
  });
});

describe("US-30 AK 1 recipe detail offline", () => {
  beforeEach(() => {
    server.recipes = [EIERREIS, TOMATENREIS];
  });

  it("shows the recipe from the stored archive, with ingredients, quantities and instructions", async () => {
    await useRecipeArchive().load();
    goOffline();
    const detail = useRecipeDetail(7);

    await detail.load();

    expect(detail.recipe.value).toEqual(TOMATENREIS);
    expect(detail.failure.value).toBeNull();
    expect(detail.offlineSince.value).toEqual(LOAD_TIME);
  });

  it("a recipe that is not in the stored archive is an offline failure", async () => {
    await useRecipeArchive().load();
    goOffline();
    const detail = useRecipeDetail(99);

    await detail.load();

    expect(detail.recipe.value).toBeNull();
    expect(detail.failure.value).toEqual({ kind: "offline" });
  });

  it("no copy yet: the offline failure stays as before", async () => {
    goOffline();
    const detail = useRecipeDetail(7);

    await detail.load();

    expect(detail.failure.value).toEqual({ kind: "offline" });
    expect(detail.offlineSince.value).toBeNull();
  });

  it("offlineSince is null while the recipe is live", async () => {
    const detail = useRecipeDetail(7);

    await detail.load();

    expect(detail.recipe.value).toEqual(TOMATENREIS);
    expect(detail.offlineSince.value).toBeNull();
  });
});

describe("US-30 AK 1 matching offline", () => {
  beforeEach(() => {
    server.recipes = [EIERREIS, TOMATENREIS];
    server.pantry = [REIS, TOMATE];
  });

  it("archive matching is computed from the stored archive and the stored pantry", async () => {
    await useArchiveMatching().load();
    goOffline();
    const matching = useArchiveMatching();

    await matching.load();

    expect(matching.failure.value).toBeNull();
    expect(matching.offlineSince.value).toEqual(LOAD_TIME);
    expect(
      matching.items.value.map((m) => [m.recipe.name, m.missingCount]),
    ).toEqual([
      ["Eierreis", 0],
      ["Tomatenreis", 0],
    ]);
    matching.fullyMatchingOnly.value = true;
    expect(matching.visible.value.map((m) => m.recipe.name)).toEqual([
      "Eierreis",
      "Tomatenreis",
    ]);
  });

  it("archive matching uses the pantry of the last connection, not an empty one", async () => {
    server.pantry = [REIS];
    await useArchiveMatching().load();
    goOffline();
    const matching = useArchiveMatching();

    await matching.load();

    const tomatenreis = matching.items.value.find((m) => m.recipe.id === 7);
    expect(tomatenreis?.missingCount).toBe(1);
    expect(tomatenreis?.missingIngredients).toEqual([TOMATE]);
  });

  it("archive matching offlineSince is the older of the two copies", async () => {
    await usePantry().load();
    vi.setSystemTime(LATER);
    await useRecipeArchive().load();
    vi.setSystemTime(new Date("2026-12-04T09:00:00Z"));
    server.online = false;
    const matching = useArchiveMatching();

    await matching.load();

    expect(matching.offlineSince.value).toEqual(LOAD_TIME);
  });

  it("archive matching without a stored pantry claims nothing about missing ingredients", async () => {
    await useRecipeArchive().load();
    goOffline();
    const matching = useArchiveMatching();

    await matching.load();

    expect(matching.items.value.map((m) => m.missingCount)).toEqual([
      null,
      null,
    ]);
  });

  it("archive matching without any copy is an offline failure", async () => {
    goOffline();
    const matching = useArchiveMatching();

    await matching.load();

    expect(matching.failure.value).toEqual({ kind: "offline" });
    expect(matching.offlineSince.value).toBeNull();
  });

  it("archive matching is live (offlineSince null) while online", async () => {
    const matching = useArchiveMatching();

    await matching.load();

    expect(matching.offlineSince.value).toBeNull();
  });

  it("recipe matching shows what is missing from the stored pantry", async () => {
    server.pantry = [REIS];
    await useArchiveMatching().load();
    goOffline();
    const matching = useRecipeMatching(7);

    await matching.load();

    expect(matching.failure.value).toBeNull();
    expect(matching.offlineSince.value).toEqual(LOAD_TIME);
    expect(matching.matched.value?.missingCount).toBe(1);
    expect(matching.matched.value?.missingIngredients).toEqual([TOMATE]);
    expect(matching.allPresent.value).toBe(false);
  });

  it("recipe matching reports all present when the stored pantry has everything", async () => {
    await useArchiveMatching().load();
    goOffline();
    const matching = useRecipeMatching(7);

    await matching.load();

    expect(matching.allPresent.value).toBe(true);
  });

  it("recipe matching without any copy is an offline failure", async () => {
    goOffline();
    const matching = useRecipeMatching(7);

    await matching.load();

    expect(matching.failure.value).toEqual({ kind: "offline" });
    expect(matching.matched.value).toBeNull();
    expect(matching.offlineSince.value).toBeNull();
  });
});

describe("US-30 AK 2 nothing can be changed offline", () => {
  beforeEach(() => {
    server.recipes = [TOMATENREIS];
    server.pantry = [REIS];
  });

  it("the hint text explains the reason in German", () => {
    expect(i18n.global.t("offline.readOnly")).not.toBe("offline.readOnly");
    expect(i18n.global.t("offline.since", { time: "03.12.2026, 08:15" })).toBe(
      "Offline – Stand vom 03.12.2026, 08:15",
    );
  });

  it("adding to the pantry fails as offline and leaves pantry and copy unchanged", async () => {
    const pantry = usePantry();
    await pantry.load();
    goOffline();
    await pantry.load();
    const copyBefore = JSON.stringify([...storage.data.entries()]);

    await pantry.add({ id: 1, name: "Tomate" });

    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(errorText(pantry.failure.value!)).toBe(
      i18n.global.t("status.offline"),
    );
    expect(pantry.items.value).toEqual([REIS]);
    expect(JSON.stringify([...storage.data.entries()])).toBe(copyBefore);
    expect(readPantry()?.data).toEqual([REIS]);
  });

  it("removing from the pantry fails as offline and leaves pantry and copy unchanged", async () => {
    const pantry = usePantry();
    await pantry.load();
    goOffline();
    await pantry.load();
    const copyBefore = JSON.stringify([...storage.data.entries()]);

    await pantry.remove(108);

    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(pantry.items.value).toEqual([REIS]);
    expect(JSON.stringify([...storage.data.entries()])).toBe(copyBefore);
  });

  it("deleting a recipe fails as offline and leaves the copy unchanged", async () => {
    await useRecipeArchive().load();
    goOffline();
    const detail = useRecipeDetail(7);
    await detail.load();
    const copyBefore = JSON.stringify([...storage.data.entries()]);

    detail.askDelete();
    const deleted = await detail.confirmDelete();

    expect(deleted).toBe(false);
    expect(detail.failure.value).toEqual({ kind: "offline" });
    expect(readRecipes()?.data).toEqual([TOMATENREIS]);
    expect(JSON.stringify([...storage.data.entries()])).toBe(copyBefore);
  });

  it("creating a recipe fails as offline, keeps the input and leaves the copy unchanged", async () => {
    await useRecipeArchive().load();
    goOffline();
    const copyBefore = JSON.stringify([...storage.data.entries()]);
    const form = useRecipeForm();
    form.name.value = "Neu";
    form.instructions.value = "Kochen.";
    form.addIngredient({ id: 108, name: "Reis" });

    const saved = await form.save();

    expect(saved).toBeNull();
    expect(form.failure.value).toEqual({ kind: "offline" });
    expect(form.name.value).toBe("Neu");
    expect(readRecipes()?.data).toEqual([TOMATENREIS]);
    expect(JSON.stringify([...storage.data.entries()])).toBe(copyBefore);
  });

  it("editing a recipe fails as offline and leaves the copy unchanged", async () => {
    await useRecipeArchive().load();
    goOffline();
    const copyBefore = JSON.stringify([...storage.data.entries()]);
    const form = useRecipeForm(7);
    form.name.value = "Anders";

    const saved = await form.save();

    expect(saved).toBeNull();
    expect(form.failure.value).toEqual({ kind: "offline" });
    expect(JSON.stringify([...storage.data.entries()])).toBe(copyBefore);
    expect(writeCalls().length).toBeGreaterThan(0);
  });

  it("a write attempt while offline never replaces the copy by fresh data", async () => {
    const pantry = usePantry();
    await pantry.load();
    goOffline();

    await pantry.add({ id: 1, name: "Tomate" });

    expect(readPantry()?.savedAt).toEqual(LOAD_TIME);
  });
});

describe("US-30 AK 3 offline after signing out shows nothing", () => {
  beforeEach(() => {
    server.recipes = [TOMATENREIS];
    server.pantry = [REIS];
  });

  it("after clearSession() the offline pantry, archive, detail and matching have no data", async () => {
    await useArchiveMatching().load();
    await usePantry().load();
    await useRecipeArchive().load();
    clearSession();
    goOffline();

    const pantry = usePantry();
    const archive = useRecipeArchive();
    const detail = useRecipeDetail(7);
    const matching = useArchiveMatching();
    await Promise.all([
      pantry.load(),
      archive.load(),
      detail.load(),
      matching.load(),
    ]);

    expect(pantry.items.value).toEqual([]);
    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(archive.recipes.value).toEqual([]);
    expect(archive.failure.value).toEqual({ kind: "offline" });
    expect(detail.recipe.value).toBeNull();
    expect(detail.failure.value).toEqual({ kind: "offline" });
    expect(matching.items.value).toEqual([]);
    expect(matching.failure.value).toEqual({ kind: "offline" });
    expect(storage.data.has("jausi.offline.recipes")).toBe(false);
    expect(storage.data.has("jausi.offline.pantry")).toBe(false);
  });
});
