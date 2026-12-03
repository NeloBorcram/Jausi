import { beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import {
  resetOfflineStorage,
  setOfflineStorage,
} from "../offline/offlineCache";
import { memoryStorage } from "../offline/testStorage";
import { usePantry } from "./usePantry";

// Finding 14: loading indicator and "Erneut versuchen" for the pantry.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const serverError: ApiResult<never> = {
  ok: false,
  kind: "error",
  status: 500,
  error: { code: "UNKNOWN", fields: [] },
};
const offline: ApiResult<never> = { ok: false, kind: "offline" };

beforeEach(() => {
  requestMock.mockReset();
  resetOfflineStorage();
  setOfflineStorage(memoryStorage());
});

describe("pantry loading", () => {
  it("is loading while GET /pantry is pending and not afterwards", async () => {
    let finish: (value: never) => void = () => {};
    requestMock.mockReturnValueOnce(
      new Promise((resolve) => (finish = resolve)) as never,
    );
    const pantry = usePantry();
    expect(pantry.loading.value).toBe(false);

    const pending = pantry.load();
    expect(pantry.loading.value).toBe(true);

    finish({ ok: true, data: [] } as never);
    await pending;
    expect(pantry.loading.value).toBe(false);
  });

  it("is not loading after a failed load", async () => {
    requestMock.mockResolvedValueOnce(serverError as never);
    const pantry = usePantry();
    await pantry.load();
    expect(pantry.loading.value).toBe(false);
  });
});

describe("pantry retry", () => {
  it("repeats GET /pantry after a server error and shows the items", async () => {
    requestMock.mockResolvedValueOnce(serverError as never);
    const pantry = usePantry();
    await pantry.load();
    expect(pantry.failure.value).not.toBeNull();

    requestMock.mockResolvedValueOnce({
      ok: true,
      data: [{ ingredientId: 1, name: "Tomate" }],
    } as never);
    await pantry.retry();

    expect(requestMock).toHaveBeenCalledTimes(2);
    expect(requestMock).toHaveBeenLastCalledWith("get", "/pantry");
    expect(pantry.failure.value).toBeNull();
    expect(pantry.items.value.map((i) => i.name)).toEqual(["Tomate"]);
    expect(pantry.loaded.value).toBe(true);
  });

  it("keeps the failure when the retry fails again (offline without copy)", async () => {
    requestMock.mockResolvedValueOnce(offline as never);
    const pantry = usePantry();
    await pantry.load();

    requestMock.mockResolvedValueOnce(offline as never);
    await pantry.retry();

    expect(requestMock).toHaveBeenCalledTimes(2);
    expect(pantry.failure.value).toEqual({ kind: "offline" });
    expect(pantry.loading.value).toBe(false);
  });

  it("is loading during the retry", async () => {
    requestMock.mockResolvedValueOnce(serverError as never);
    const pantry = usePantry();
    await pantry.load();

    let finish: (value: never) => void = () => {};
    requestMock.mockReturnValueOnce(
      new Promise((resolve) => (finish = resolve)) as never,
    );
    const pending = pantry.retry();
    expect(pantry.loading.value).toBe(true);
    finish({ ok: true, data: [] } as never);
    await pending;
    expect(pantry.loading.value).toBe(false);
  });
});
