import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import {
  confirmAccount,
  resetSession,
  sessionRevision,
} from "../account/useSession";
import { ok, apiError } from "../recipes/testData";
import { useArchiveMatching } from "./useMatching";

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));
const mock = vi.mocked(request);
beforeEach(() => {
  resetSession();
  confirmAccount("test@example.org", null, "41");
  mock.mockReset();
});

describe("starter pantry snapshot", () => {
  it("uses the existing parallel loads, even without private recipes, and ignores used-up ingredients", async () => {
    mock.mockImplementation((async (_method: string, path: string) =>
      path === "/recipes"
        ? ok([])
        : ok([
            { ingredientId: 108, name: "Reis" },
            { ingredientId: 1, name: "Tomate", usedUp: true },
          ])) as never);
    const archive = useArchiveMatching();
    expect(archive.pantryIds.value).toBeNull();
    await archive.load();
    expect(mock).toHaveBeenCalledTimes(2);
    expect(archive.archiveEmpty.value).toBe(true);
    expect([...archive.pantryIds.value!]).toEqual([108]);
    sessionRevision.value++;
    expect(archive.pantryIds.value).toBeNull();
  });
  it("clears stale pantry data on a failed reload", async () => {
    mock.mockImplementation((async (_method: string, path: string) =>
      path === "/recipes"
        ? ok([])
        : ok([{ ingredientId: 108, name: "Reis" }])) as never);
    const archive = useArchiveMatching();
    await archive.load();
    expect([...archive.pantryIds.value!]).toEqual([108]);
    mock.mockImplementation((async (_method: string, path: string) =>
      path === "/recipes" ? ok([]) : apiError(500, "UNKNOWN")) as never);
    await archive.load();
    expect(archive.pantryIds.value).toBeNull();
  });
});
