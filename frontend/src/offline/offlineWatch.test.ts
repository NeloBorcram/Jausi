import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { isOffline } from "../api/client";
import * as offlineStatus from "./offlineStatus";

// #161: a server outage shows while the user is editing, not only on save. While the page is
// visible the app probes the server in the background and the badge follows the result.
// Proposed API (not yet implemented): watchServerWhileVisible(page) in offlineStatus.ts,
// returning a stop function, and BACKGROUND_PROBE_MS = 30_000.

type Page = Pick<
  Document,
  "visibilityState" | "addEventListener" | "removeEventListener"
>;
const watchServerWhileVisible = (
  offlineStatus as unknown as {
    watchServerWhileVisible?: (page: Page) => () => void;
  }
).watchServerWhileVisible;
const INTERVAL = 30_000;

const fetchMock = vi.fn<typeof fetch>();
let stops: (() => void)[];

function reachable(): void {
  fetchMock.mockImplementation(async () => Response.json({}, { status: 200 }));
}

function unreachable(): void {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
}

const probes = () => fetchMock.mock.calls.length;
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function fakePage(initial: DocumentVisibilityState = "visible") {
  const target = new EventTarget();
  const page = {
    visibilityState: initial,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    show(state: DocumentVisibilityState) {
      page.visibilityState = state;
      target.dispatchEvent(new Event("visibilitychange"));
    },
  };
  return page;
}

function start(page = fakePage()) {
  expect(
    watchServerWhileVisible,
    "watchServerWhileVisible exported",
  ).toBeTypeOf("function");
  stops.push(watchServerWhileVisible!(page));
  return page;
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  isOffline.value = false;
  stops = [];
});

afterEach(async () => {
  for (const stop of stops) stop();
  isOffline.value = false;
  await nextTick();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("background probe while the page is visible (#161)", () => {
  it("probes every 30 s without any user action", async () => {
    reachable();
    start();

    await advance(INTERVAL - 1);
    expect(probes()).toBe(0);
    await advance(1);
    expect(probes()).toBe(1);
    await advance(INTERVAL);
    expect(probes()).toBe(2);
    expect(fetchMock.mock.calls[0]?.[1]?.method ?? "GET").toBe("GET");
  });

  it("shows the badge when a probe fails", async () => {
    unreachable();
    start();

    await advance(INTERVAL);

    expect(isOffline.value).toBe(true);
    expect(offlineStatus.writesBlocked.value).toBe(true);
  });

  it("clears the badge when a later probe succeeds", async () => {
    unreachable();
    start();
    await advance(INTERVAL);
    expect(isOffline.value).toBe(true);

    reachable();
    await advance(INTERVAL);

    expect(isOffline.value).toBe(false);
  });

  it("does not probe while the page is hidden", async () => {
    reachable();
    start(fakePage("hidden"));

    await advance(3 * INTERVAL);

    expect(probes()).toBe(0);
  });

  it("stops when the page is hidden and resumes when it is visible again", async () => {
    reachable();
    const page = start();
    await advance(INTERVAL);
    expect(probes()).toBe(1);

    page.show("hidden");
    await advance(3 * INTERVAL);
    expect(probes()).toBe(1);

    page.show("visible");
    await advance(INTERVAL);
    expect(probes()).toBeGreaterThan(1);
  });

  it("stops probing after the returned stop function is called", async () => {
    reachable();
    start();
    for (const stop of stops.splice(0)) stop();

    await advance(3 * INTERVAL);

    expect(probes()).toBe(0);
  });
});
