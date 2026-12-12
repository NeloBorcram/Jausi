import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import { resetSession, useSession } from "../account/useSession";
import { useArchiveMatching, useRecipeMatching } from "../matching/useMatching";
import { usePantry } from "../pantry/usePantry";
import { EIERREIS, TOMATENREIS, apiError, ok } from "../recipes/testData";
import { useRecipeDetail } from "../recipes/useRecipeDetail";
import {
  MAX_COPY_AGE_MS,
  readPantry,
  readRecipes,
  registerOfflineCleanup,
  savePantry,
  saveRecipes,
  setOfflineClock,
  setOfflineStorage,
} from "./offlineCache";
import { memoryStorage } from "./testStorage";

// US-30 (issue #20): proxy errors count as unreachable, the copy belongs to the
// signed-in person, and it expires after 7 days.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const REIS = { ingredientId: 108, name: "Reis" };
const TOMATE = { ingredientId: 1, name: "Tomate" };
const LOAD_TIME = new Date("2026-12-03T08:15:00Z");
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

let storage: ReturnType<typeof memoryStorage>;
let status: number | "offline" | null;
let now: Date;

function setNow(time: Date): void {
  now = time;
  vi.setSystemTime(time);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  resetSession();
  useSession().email.value = "a@example.org";
  registerOfflineCleanup();
  storage = memoryStorage();
  setOfflineStorage(storage);
  setOfflineClock(() => now);
  setNow(LOAD_TIME);
  status = null;
  requestMock.mockReset();
  requestMock.mockImplementation((async (
    method: string,
    path: string,
    opts?: { params?: { id: number } },
  ) => {
    if (method === "post" && path === "/session") {
      return ok({ email: "b@example.org" });
    }
    if (method === "post" && path === "/account") {
      return ok({ email: "b@example.org" });
    }
    if (method === "get" && path === "/session") {
      return ok({ email: "a@example.org" });
    }
    if (status === "offline") return { ok: false, kind: "offline" };
    if (status !== null) return apiError(status, "UNKNOWN");
    if (path === "/recipes") return ok([EIERREIS, TOMATENREIS]);
    if (path === "/recipes/{id}") {
      const found = [EIERREIS, TOMATENREIS].find(
        (r) => r.id === opts?.params?.id,
      );
      return found ? ok(found) : apiError(404, "NOT_FOUND");
    }
    if (path === "/pantry") return ok([REIS, TOMATE]);
    throw new Error(`unexpected request ${path}`);
  }) as never);
});

afterEach(() => {
  setOfflineClock(null);
  vi.useRealTimers();
});

/** Fills the copy through the composables, then changes the server state. */
async function loadOnline(): Promise<void> {
  await usePantry().load();
  await useArchiveMatching().load();
}

describe("US-30 AK 1 proxy errors 502, 503, 504 mean the server is unreachable", () => {
  for (const code of [502, 503, 504]) {
    describe(`HTTP ${code}`, () => {
      beforeEach(async () => {
        await loadOnline();
        status = code;
        setNow(new Date(LOAD_TIME.getTime() + DAY));
      });

      it("pantry shows the copy", async () => {
        const pantry = usePantry();
        await pantry.load();

        expect(pantry.items.value).toEqual([REIS, TOMATE]);
        expect(pantry.failure.value).toBeNull();
        expect(pantry.offlineSince.value).toEqual(LOAD_TIME);
      });

      it("archive shows the copy", async () => {
        const archive = useArchiveMatching();
        await archive.load();

        expect(archive.items.value.map((m) => m.recipe)).toEqual([
          EIERREIS,
          TOMATENREIS,
        ]);
        expect(archive.failure.value).toBeNull();
        expect(archive.offlineSince.value).toEqual(LOAD_TIME);
      });

      it("recipe detail shows the copy", async () => {
        const detail = useRecipeDetail(7);
        await detail.load();

        expect(detail.recipe.value).toEqual(TOMATENREIS);
        expect(detail.failure.value).toBeNull();
        expect(detail.offlineSince.value).toEqual(LOAD_TIME);
      });

      it("archive matching is computed from the copies", async () => {
        const matching = useArchiveMatching();
        await matching.load();

        expect(matching.failure.value).toBeNull();
        expect(matching.offlineSince.value).toEqual(LOAD_TIME);
        expect(matching.items.value.map((m) => m.missingCount)).toEqual([0, 0]);
      });

      it("recipe matching is computed from the copies", async () => {
        const matching = useRecipeMatching(7);
        await matching.load();

        expect(matching.failure.value).toBeNull();
        expect(matching.offlineSince.value).toEqual(LOAD_TIME);
        expect(matching.allPresent.value).toBe(true);
      });
    });
  }

  for (const code of [500, 404, 401]) {
    it(`HTTP ${code} is not answered from the copy`, async () => {
      await loadOnline();
      status = code;
      const pantry = usePantry();
      const archive = useArchiveMatching();
      const detail = useRecipeDetail(7);
      const matching = useArchiveMatching();

      await Promise.all([
        pantry.load(),
        archive.load(),
        detail.load(),
        matching.load(),
      ]);

      expect(pantry.items.value).toEqual([]);
      expect(pantry.offlineSince.value).toBeNull();
      expect(archive.items.value.map((m) => m.recipe)).toEqual([]);
      expect(archive.offlineSince.value).toBeNull();
      expect(detail.recipe.value).toBeNull();
      expect(detail.offlineSince.value).toBeNull();
      expect(matching.items.value).toEqual([]);
      expect(matching.offlineSince.value).toBeNull();
      expect(pantry.failure.value?.kind).toBe("error");
    });
  }
});

describe("US-30 AK 3 the copy belongs to the signed-in person", () => {
  beforeEach(async () => {
    await loadOnline();
    expect(readPantry()).not.toBeNull();
  });

  async function nothingShownOffline(): Promise<void> {
    status = "offline";
    const pantry = usePantry();
    const archive = useArchiveMatching();
    const matching = useArchiveMatching();
    await Promise.all([pantry.load(), archive.load(), matching.load()]);

    expect(pantry.items.value).toEqual([]);
    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(archive.items.value.map((m) => m.recipe)).toEqual([]);
    expect(archive.failure.value).toEqual({ kind: "offline" });
    expect(matching.items.value).toEqual([]);
    expect(matching.failure.value).toEqual({ kind: "offline" });
  }

  it("a successful login removes the copy of the previous person", async () => {
    const outcome = await useSession().login("b@example.org", "pw");

    expect(outcome).toEqual({ ok: true });
    expect(readPantry()).toBeNull();
    expect(readRecipes()).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it("after a login, the new person's offline first load shows nothing of the old copy", async () => {
    await useSession().login("b@example.org", "pw");

    await nothingShownOffline();
  });

  it("a successful registration removes the copy of the previous person", async () => {
    const outcome = await useSession().register("b@example.org", "pw");

    expect(outcome).toEqual({ ok: true });
    expect(readPantry()).toBeNull();
    expect(readRecipes()).toBeNull();
  });

  it("after a registration, the new person's offline first load shows nothing of the old copy", async () => {
    await useSession().register("b@example.org", "pw");

    await nothingShownOffline();
  });

  it("a failed login keeps the copy", async () => {
    const failed: ApiResult<never> = {
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "LOGIN_FAILED", fields: [] },
    };
    requestMock.mockResolvedValueOnce(failed as never);

    await useSession().login("b@example.org", "wrong");

    expect(readPantry()?.data).toEqual([REIS, TOMATE]);
    expect(readRecipes()?.data).toEqual([EIERREIS, TOMATENREIS]);
  });

  it("restoring the session after a page reload keeps the copy of the same person", async () => {
    await useSession().load();

    expect(readPantry()?.data).toEqual([REIS, TOMATE]);
    expect(readRecipes()?.data).toEqual([EIERREIS, TOMATENREIS]);
  });
});

describe("US-30 the copy expires after 7 days", () => {
  beforeEach(() => {
    saveRecipes([EIERREIS, TOMATENREIS], LOAD_TIME);
    savePantry([REIS, TOMATE], LOAD_TIME);
    status = "offline";
  });

  it("the maximum age is 7 days", () => {
    expect(MAX_COPY_AGE_MS).toBe(7 * DAY);
  });

  it("a copy of 7 days minus a minute is still shown", async () => {
    setNow(new Date(LOAD_TIME.getTime() + 7 * DAY - MINUTE));
    const pantry = usePantry();
    const archive = useArchiveMatching();

    await Promise.all([pantry.load(), archive.load()]);

    expect(pantry.items.value).toEqual([REIS, TOMATE]);
    expect(pantry.offlineSince.value).toEqual(LOAD_TIME);
    expect(archive.items.value.map((m) => m.recipe)).toEqual([
      EIERREIS,
      TOMATENREIS,
    ]);
    expect(readPantry()).not.toBeNull();
  });

  it("a copy older than 7 days is not shown by pantry, archive, detail and matching", async () => {
    setNow(new Date(LOAD_TIME.getTime() + 7 * DAY + MINUTE));
    const pantry = usePantry();
    const archive = useArchiveMatching();
    const detail = useRecipeDetail(7);
    const matching = useArchiveMatching();
    const single = useRecipeMatching(7);

    await Promise.all([
      pantry.load(),
      archive.load(),
      detail.load(),
      matching.load(),
      single.load(),
    ]);

    expect(pantry.items.value).toEqual([]);
    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(pantry.offlineSince.value).toBeNull();
    expect(archive.items.value.map((m) => m.recipe)).toEqual([]);
    expect(archive.failure.value).toEqual({ kind: "offline" });
    expect(detail.recipe.value).toBeNull();
    expect(detail.failure.value).toEqual({ kind: "offline" });
    expect(matching.items.value).toEqual([]);
    expect(matching.failure.value).toEqual({ kind: "offline" });
    expect(single.matched.value).toBeNull();
    expect(single.failure.value).toEqual({ kind: "offline" });
  });

  it("an expired copy is removed from the storage when it is read", () => {
    setNow(new Date(LOAD_TIME.getTime() + 7 * DAY + MINUTE));

    expect(readRecipes()).toBeNull();
    expect(readPantry()).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it("only the expired part is removed: a fresher pantry stays", () => {
    savePantry([REIS], new Date(LOAD_TIME.getTime() + 3 * DAY));
    setNow(new Date(LOAD_TIME.getTime() + 7 * DAY + MINUTE));

    expect(readRecipes()).toBeNull();
    expect(readPantry()?.data).toEqual([REIS]);
  });

  it("a successful load renews the copy, so it lives 7 days from that load", async () => {
    setNow(new Date(LOAD_TIME.getTime() + 6 * DAY));
    status = null;
    await usePantry().load();
    status = "offline";
    setNow(new Date(LOAD_TIME.getTime() + 12 * DAY));
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.items.value).toEqual([REIS, TOMATE]);
    expect(pantry.offlineSince.value).toEqual(
      new Date(LOAD_TIME.getTime() + 6 * DAY),
    );
  });
});
