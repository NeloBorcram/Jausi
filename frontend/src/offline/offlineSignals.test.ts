import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import { clearSession, resetSession, useSession } from "../account/useSession";
import { TOMATENREIS } from "../recipes/testData";
import {
  listenForSignOutInOtherTabs,
  readRecipes,
  registerOfflineCleanup,
  setOfflineStorage,
} from "./offlineCache";
import { memoryStorage } from "./testStorage";

// US-30 review: signal-based cross-tab sign-out, pending server logout, legacy copies.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);
const T1 = new Date("2026-12-03T08:15:00Z");
const ANNA = "anna@example.org";
const SIGNOUT_KEY = "jausi.signout";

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

function storageEvent(key: string | null, newValue: string | null): Event {
  return Object.assign(new Event("storage"), { key, newValue });
}

describe("US-30 cross-tab sign-out uses a dedicated signal", () => {
  function tab(): EventTarget {
    const target = new EventTarget();
    listenForSignOutInOtherTabs(target);
    return target;
  }

  it("a sign-out writes the signal key with a timestamp", () => {
    useSession().email.value = ANNA;
    useSession().accountId.value = "41";

    clearSession();

    expect(storage.data.get(SIGNOUT_KEY)).toBeDefined();
    expect(Number.isNaN(Number(storage.data.get(SIGNOUT_KEY)))).toBe(false);
  });

  it("another tab signs out while no copy exists: this tab signs out", () => {
    const session = useSession();
    session.email.value = ANNA;
    session.accountId.value = "41";
    const target = tab();

    target.dispatchEvent(storageEvent(SIGNOUT_KEY, "1764750000000"));

    expect(session.email.value).toBeNull();
  });

  it("another tab only removes an expired or foreign copy: this tab stays signed in", () => {
    const session = useSession();
    session.email.value = ANNA;
    session.accountId.value = "41";
    const target = tab();

    target.dispatchEvent(storageEvent("jausi.offline.v2.recipes", null));
    target.dispatchEvent(storageEvent("jausi.offline.v2.pantry", null));

    expect(session.email.value).toBe(ANNA);
  });
});

describe("US-30 pending server logout after an offline logout", () => {
  function calls(): string[] {
    return requestMock.mock.calls.map(([method, path]) => `${method} ${path}`);
  }

  async function logoutOffline() {
    const session = useSession();
    session.email.value = ANNA;
    session.accountId.value = "41";
    requestMock.mockResolvedValueOnce({ ok: false, kind: "offline" } as never);
    await session.logout();
    requestMock.mockReset();
    return session;
  }

  it("the next load sends DELETE /session before GET /session", async () => {
    const session = await logoutOffline();
    requestMock.mockResolvedValueOnce({ ok: true, data: undefined } as never);
    requestMock.mockResolvedValueOnce({
      ok: true,
      data: { email: ANNA, accountId: "41" },
    } as never);

    await session.load();

    expect(calls().slice(0, 2)).toEqual(["delete /session", "get /session"]);
  });

  it("the marker is cleared after a successful DELETE", async () => {
    const session = await logoutOffline();
    requestMock.mockImplementation(async (method) =>
      method === "delete"
        ? ({ ok: true, data: undefined } as never)
        : ({
            ok: false,
            kind: "error",
            status: 401,
            error: { code: "UNAUTHENTICATED", fields: [] },
          } as never),
    );
    await session.load();
    requestMock.mockClear();

    await session.load();

    expect(calls()).toEqual(["get /session"]);
  });

  it("the marker is cleared after a 401 on DELETE", async () => {
    const session = await logoutOffline();
    requestMock.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "UNAUTHENTICATED", fields: [] },
    } as never);
    requestMock.mockResolvedValue({
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "UNAUTHENTICATED", fields: [] },
    } as never);
    await session.load();
    requestMock.mockClear();

    await session.load();

    expect(calls()).toEqual(["get /session"]);
  });

  it("while DELETE still cannot be sent, the old session is not restored", async () => {
    const session = await logoutOffline();
    requestMock.mockResolvedValue({ ok: false, kind: "offline" } as never);

    const outcome = await session.load();

    expect(outcome).toEqual({ ok: false, kind: "offline" });
    expect(session.email.value).toBeNull();
    expect(calls()).not.toContain("get /session");
  });
});

describe("US-30 legacy copies", () => {
  it("a copy without an owner is removed when read", () => {
    storage.data.set(
      "jausi.offline.v2.recipes",
      JSON.stringify({ savedAt: T1.toISOString(), data: [TOMATENREIS] }),
    );

    expect(readRecipes()).toBeNull();
    expect(storage.data.has("jausi.offline.v2.recipes")).toBe(false);
  });
});

describe("US-30 pending server logout: login and error handling", () => {
  const PENDING_KEY = "jausi.logout.pending";

  function calls(): string[] {
    return requestMock.mock.calls.map(([method, path]) => `${method} ${path}`);
  }

  function httpError(status: number): never {
    return {
      ok: false,
      kind: "error",
      status,
      error: { code: "UNKNOWN", fields: [] },
    } as never;
  }

  async function logoutOffline() {
    const session = useSession();
    session.email.value = ANNA;
    session.accountId.value = "41";
    requestMock.mockResolvedValueOnce({ ok: false, kind: "offline" } as never);
    await session.logout();
    requestMock.mockReset();
    return session;
  }

  it.each([
    ["login", (s: ReturnType<typeof useSession>) => s.login(ANNA, "secret123")],
    [
      "register",
      (s: ReturnType<typeof useSession>) => s.register(ANNA, "secret123"),
    ],
  ])(
    "a successful %s clears the marker, so load sends no DELETE",
    async (_n, act) => {
      const session = await logoutOffline();
      requestMock.mockResolvedValueOnce({
        ok: true,
        data: { email: ANNA, accountId: "41" },
      } as never);
      await act(session);
      expect(storage.data.has(PENDING_KEY)).toBe(false);
      requestMock.mockReset();
      requestMock.mockResolvedValue({
        ok: true,
        data: { email: ANNA, accountId: "41" },
      } as never);

      await session.load();

      expect(calls()).toEqual(["get /session"]);
      expect(session.email.value).toBe(ANNA);
    },
  );

  it.each([400, 403, 404, 500])(
    "a pending DELETE failing with %i retains the sign-out and never restores the old account",
    async (status) => {
      const session = await logoutOffline();
      requestMock.mockResolvedValueOnce(httpError(status));
      requestMock.mockResolvedValueOnce({
        ok: true,
        data: { email: ANNA, accountId: "41" },
      } as never);

      await session.load();

      expect(calls()).toEqual(["delete /session"]);
      expect(storage.data.has(PENDING_KEY)).toBe(true);
      expect(session.state.value).toBe("signedOut");
      expect(session.email.value).toBeNull();
      expect(session.accountId.value).toBeNull();
    },
  );

  it.each([502, 503, 504])(
    "a pending DELETE answered with proxy status %i keeps the marker",
    async (status) => {
      const session = await logoutOffline();
      requestMock.mockResolvedValueOnce(httpError(status));

      await session.load();

      expect(calls()).toEqual(["delete /session"]);
      expect(storage.data.has(PENDING_KEY)).toBe(true);
      expect(session.email.value).toBeNull();
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
});
