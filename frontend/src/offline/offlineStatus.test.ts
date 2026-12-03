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
