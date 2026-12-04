import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOffline } from "../api/client";
import { usePantry } from "../pantry/usePantry";
import { useRecipeForm } from "../recipes/useRecipeForm";
import { writesBlocked } from "./offlineStatus";
import { setOfflineStorage } from "./offlineCache";
import { memoryStorage } from "./testStorage";

// B7: a proxy error (502, 503, 504) on a change means "no connection", like on a load.

const fetchMock = vi.fn<typeof fetch>();
const REIS = { ingredientId: 108, name: "Reis" };

function proxyError(status: number): void {
  fetchMock.mockImplementation(
    async () => new Response("<html>Bad Gateway</html>", { status }),
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  setOfflineStorage(memoryStorage());
  isOffline.value = false;
});

afterEach(() => {
  isOffline.value = false;
  vi.unstubAllGlobals();
});

describe.each([502, 503, 504])("a change answered with HTTP %i", (status) => {
  function expectNoConnection(failure: { kind: string } | null): void {
    expect(writesBlocked.value).toBe(true);
    // Either no page message at all or the "no connection" one, never a server error.
    expect(failure?.kind ?? "offline").toBe("offline");
  }

  async function loadedPantry() {
    fetchMock.mockImplementation(async () => Response.json([REIS]));
    const pantry = usePantry();
    await pantry.load();
    proxyError(status);
    return pantry;
  }

  it("adding to the pantry reports no connection", async () => {
    const pantry = await loadedPantry();

    await pantry.add({ id: 1, name: "Tomate" });

    expectNoConnection(pantry.failure.value);
    expect(pantry.items.value).toEqual([REIS]);
  });

  it("removing from the pantry reports no connection", async () => {
    const pantry = await loadedPantry();

    await pantry.remove(REIS.ingredientId);

    expectNoConnection(pantry.failure.value);
    expect(pantry.items.value).toEqual([REIS]);
  });

  it("saving a recipe reports no connection and keeps the input", async () => {
    proxyError(status);
    const form = useRecipeForm();
    form.name.value = "Tomatenreis";

    expect(await form.save()).toBeNull();

    expectNoConnection(form.failure.value);
    expect(form.name.value).toBe("Tomatenreis");
  });
});
