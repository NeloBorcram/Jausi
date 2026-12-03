import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOffline, request } from "../api/client";
import {
  listenForConnectionChanges,
  onReconnect,
  writesBlocked,
} from "./offlineStatus";

// UX click-through: the offline banner follows the browser's connection events right away,
// not only at the next page change.

const fetchMock = vi.fn<typeof fetch>();
let target: EventTarget;
let stops: (() => void)[];

function reachable(): void {
  fetchMock.mockImplementation(async () => Response.json([], { status: 200 }));
}

function unreachable(): void {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
}

/** Lets pending reloads and requests finish. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  isOffline.value = false;
  target = new EventTarget();
  stops = [listenForConnectionChanges(target)];
});

afterEach(() => {
  for (const stop of stops) stop();
  vi.unstubAllGlobals();
});

describe("connection events", () => {
  it("an offline event shows the banner and blocks writes at once", () => {
    target.dispatchEvent(new Event("offline"));

    expect(isOffline.value).toBe(true);
    expect(writesBlocked.value).toBe(true);
  });

  it("an online event runs the registered reload of the current page", async () => {
    reachable();
    const reload = vi.fn();
    stops.push(onReconnect(reload));
    target.dispatchEvent(new Event("offline"));

    target.dispatchEvent(new Event("online"));

    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it("back online with a reachable server: the banner goes away and writes are possible", async () => {
    reachable();
    stops.push(
      onReconnect(async () => {
        await request("get", "/pantry");
      }),
    );
    target.dispatchEvent(new Event("offline"));
    expect(isOffline.value).toBe(true);

    target.dispatchEvent(new Event("online"));

    await vi.waitFor(() => expect(isOffline.value).toBe(false));
    expect(writesBlocked.value).toBe(false);
  });

  it("back online on a page without a reload: the banner still goes away when the server answers", async () => {
    reachable();
    target.dispatchEvent(new Event("offline"));
    expect(isOffline.value).toBe(true);

    target.dispatchEvent(new Event("online"));

    await vi.waitFor(() => expect(isOffline.value).toBe(false));
  });

  it("back online but the server is still unreachable: the banner stays", async () => {
    unreachable();
    const reload = vi.fn(async () => {
      await request("get", "/pantry");
    });
    stops.push(onReconnect(reload));
    target.dispatchEvent(new Event("offline"));

    target.dispatchEvent(new Event("online"));

    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    await settle();
    expect(isOffline.value).toBe(true);
    expect(writesBlocked.value).toBe(true);
  });

  it("a reload that was removed (page left) is not run", async () => {
    reachable();
    const kept = vi.fn();
    const removed = vi.fn();
    stops.push(onReconnect(kept));
    onReconnect(removed)();
    target.dispatchEvent(new Event("offline"));

    target.dispatchEvent(new Event("online"));

    await vi.waitFor(() => expect(kept).toHaveBeenCalled());
    expect(removed).not.toHaveBeenCalled();
  });

  it("after stopping, connection events change nothing", () => {
    stops.shift()!();

    target.dispatchEvent(new Event("offline"));

    expect(isOffline.value).toBe(false);
  });
});

describe("overlapping reconnect attempts: only the latest decides", () => {
  /** The first request waits for the test; every later one gets `later`. */
  function firstRequestPending(later: "reachable" | "unreachable") {
    let settleFirst!: (ok: boolean) => void;
    const first = new Promise<Response>((resolve, reject) => {
      settleFirst = (ok) =>
        ok
          ? resolve(Response.json([], { status: 200 }))
          : reject(new TypeError("Failed to fetch"));
    });
    fetchMock.mockImplementationOnce(() => first);
    fetchMock.mockImplementation(async () => {
      if (later === "unreachable") throw new TypeError("Failed to fetch");
      return Response.json([], { status: 200 });
    });
    return settleFirst;
  }

  /** online → attempt A hangs; offline; online → attempt B. */
  async function twoAttempts(): Promise<void> {
    stops.push(
      onReconnect(async () => {
        await request("get", "/pantry");
      }),
    );
    target.dispatchEvent(new Event("offline"));
    target.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    target.dispatchEvent(new Event("offline"));
    target.dispatchEvent(new Event("online"));
    await settle();
  }

  it("an older attempt that fails late does not bring the banner back", async () => {
    const settleA = firstRequestPending("reachable");
    await twoAttempts();

    settleA(false);
    await settle();

    await vi.waitFor(() => expect(isOffline.value).toBe(false));
    expect(writesBlocked.value).toBe(false);
  });

  it("an older attempt that succeeds late does not hide the banner when the latest failed", async () => {
    const settleA = firstRequestPending("unreachable");
    await twoAttempts();

    settleA(true);
    await settle();

    expect(isOffline.value).toBe(true);
    expect(writesBlocked.value).toBe(true);
  });
});
