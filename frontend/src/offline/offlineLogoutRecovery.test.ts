import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { Router } from "vue-router";
import { request, type ApiResult } from "../api/client";
import {
  clearSession,
  confirmAccount,
  prepareIdentitySignIn,
  recheckSignedOut,
  resetSession,
  useSession,
} from "../account/useSession";
import { signOutAndLeave } from "../account/signOut";
import {
  readPantry,
  registerOfflineCleanup,
  savePantry,
  setOfflineStorage,
} from "./offlineCache";
import { memoryStorage } from "./testStorage";

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const mock = vi.mocked(request);
const marker = "jausi.logout.pending";
const email = "prior@example.org";
let storage: ReturnType<typeof memoryStorage>;
const error = (status: number): ApiResult<unknown> => ({
  ok: false,
  kind: "error",
  status,
  error: { code: "UNKNOWN", fields: [] },
});
const formerSession = {
  ok: true,
  data: { email, accountId: "41" },
};

beforeEach(() => {
  resetSession();
  storage = memoryStorage();
  setOfflineStorage(storage);
  registerOfflineCleanup();
  mock.mockReset();
  confirmAccount(email, null, "41");
  savePantry([{ ingredientId: 108, name: "Reis" }], new Date());
});

afterEach(() => {
  vi.unstubAllGlobals();
  setOfflineStorage(null);
  resetSession();
});

function expectSignedOut() {
  const session = useSession();
  expect(session.state.value).toBe("signedOut");
  expect(session.email.value).toBeNull();
  expect(session.accountId.value).toBeNull();
  expect(readPantry()).toBeNull();
  expect(storage.data.has("jausi.offline.v2.pantry")).toBe(false);
}

describe("pending sign-out cannot restore prior user data", () => {
  it.each([403, 500])(
    "retries a pending server logout after HTTP %i without adopting the old session",
    async (status) => {
      vi.stubGlobal("navigator", { onLine: false });
      await useSession().logout();
      expect(storage.data.has(marker)).toBe(true);
      expectSignedOut();
      vi.stubGlobal("navigator", { onLine: true });
      mock.mockResolvedValueOnce(error(status) as never);
      mock.mockResolvedValueOnce(formerSession as never);

      await useSession().load();

      expect(mock).toHaveBeenCalledExactlyOnceWith("delete", "/session");
      expect(storage.data.has(marker)).toBe(true);
      expectSignedOut();
    },
  );

  it("retains a pending logout after the online sign-out UI encounters HTTP 500", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    mock.mockResolvedValueOnce(error(500) as never);
    const push = vi.fn().mockResolvedValue(undefined);
    await signOutAndLeave({ push } as unknown as Router);
    expect(push).toHaveBeenCalledExactlyOnceWith({ name: "login" });
    expectSignedOut();
    expect(storage.data.has(marker)).toBe(true);
    mock.mockReset();
    mock.mockResolvedValueOnce(error(500) as never);
    mock.mockResolvedValueOnce(formerSession as never);

    await useSession().load();

    expect(mock).toHaveBeenCalledExactlyOnceWith("delete", "/session");
    expectSignedOut();
  });

  it("blocks normal identity sign-in until a pending logout is acknowledged", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    await useSession().logout();
    vi.stubGlobal("navigator", { onLine: true });
    mock.mockResolvedValueOnce(error(500) as never);
    expect(await prepareIdentitySignIn()).toBe(false);
    expect(storage.data.has(marker)).toBe(true);
    expectSignedOut();
    mock.mockResolvedValueOnce({ ok: true, data: undefined } as never);
    expect(await prepareIdentitySignIn()).toBe(true);
    expect(storage.data.has(marker)).toBe(false);
    expect(
      mock.mock.calls.map(([method, path]) => `${method} ${path}`),
    ).toEqual(["delete /session", "delete /session"]);
    mock.mockClear();
    expect(await prepareIdentitySignIn()).toBe(true);
    expect(mock).not.toHaveBeenCalled();
  });

  it("ignores a late GET session response after an explicit logout", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    let answer!: (result: typeof formerSession) => void;
    mock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }) as never,
    );
    const loading = useSession().load();
    await vi.waitFor(() =>
      expect(mock).toHaveBeenCalledWith("get", "/session"),
    );
    mock.mockResolvedValueOnce({ ok: true, data: undefined } as never);
    await useSession().logout();
    expectSignedOut();
    answer(formerSession);
    await loading;
    expectSignedOut();
  });

  it("ignores a late signed-out recheck after a newer offline logout", async () => {
    clearSession();
    let answer!: (result: typeof formerSession) => void;
    mock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }) as never,
    );
    const checking = recheckSignedOut();
    await vi.waitFor(() =>
      expect(mock).toHaveBeenCalledWith("get", "/session"),
    );
    vi.stubGlobal("navigator", { onLine: false });
    await useSession().logout();
    expect(storage.data.has(marker)).toBe(true);
    answer(formerSession);
    await checking;
    expectSignedOut();
  });
});
