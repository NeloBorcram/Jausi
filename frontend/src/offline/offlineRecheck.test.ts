import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, defineComponent, nextTick, ref } from "vue";
import { isOffline, request } from "../api/client";
import {
  onReconnect,
  recheckWhileBlocked,
  useOfflineCopy,
  writesBlocked,
} from "./offlineStatus";

// US-30: after a server restart the banner and the write lock go away without a user
// action, although the browser stayed online the whole time.

const fetchMock = vi.fn<typeof fetch>();
let stops: (() => void)[];

function reachable(): void {
  fetchMock.mockImplementation(async () => Response.json([], { status: 200 }));
}

function unreachable(): void {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
}

/** Answer of the proxy while the backend is down or restarting. */
function proxyError(status: number): void {
  fetchMock.mockImplementation(
    async () => new Response("<html>Bad Gateway</html>", { status }),
  );
}

/** Requests of the probe; reloads in these tests use other paths. */
function probes(): number {
  return fetchMock.mock.calls.filter(([url]) => url === "/api/session").length;
}

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Stand-in for the document (Node environment). */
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
  const stop = recheckWhileBlocked(page);
  stops.push(stop);
  return { page, stop };
}

async function block(): Promise<void> {
  isOffline.value = true;
  await nextTick();
}

/** Mounts a component without a DOM that shows the local copy (useOfflineCopy). */
function showLocalCopy() {
  const since = ref<Date | null>(new Date("2026-12-03T08:15:00Z"));
  const noop = () => {};
  const { createApp } = createRenderer<object, object>({
    patchProp: noop,
    insert: noop,
    remove: noop,
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText: noop,
    setElementText: noop,
    parentNode: () => null,
    nextSibling: () => null,
  });
  const app = createApp(
    defineComponent({
      setup() {
        useOfflineCopy(() => since.value);
        return () => null;
      },
    }),
  );
  app.mount({});
  stops.push(() => app.unmount());
  return since;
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

describe("probe schedule while writes are blocked", () => {
  it("sends GET /api/session first after 5 s", async () => {
    unreachable();
    start();
    await block();

    await advance(4999);
    expect(probes()).toBe(0);
    await advance(1);

    expect(probes()).toBe(1);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("GET");
  });

  it("doubles the delay and caps it at 30 s", async () => {
    unreachable();
    start();
    await block();
    await advance(5000);
    expect(probes()).toBe(1);

    let expected = 1;
    for (const delay of [10_000, 20_000, 30_000, 30_000]) {
      await advance(delay - 1);
      expect(probes()).toBe(expected);
      await advance(1);
      expect(probes()).toBe(++expected);
    }
  });

  it("also starts when writes are already blocked at the call", async () => {
    unreachable();
    await block();
    start();

    await advance(5000);

    expect(probes()).toBe(1);
  });

  it("does not probe while not blocked, only once blocked", async () => {
    unreachable();
    start();
    await advance(120_000);
    expect(probes()).toBe(0);

    await block();
    await advance(5000);

    expect(probes()).toBe(1);
  });

  it("ends once unblocked; the next outage starts again at 5 s", async () => {
    unreachable();
    start();
    await block();
    await advance(15_000);
    expect(probes()).toBe(2);

    isOffline.value = false;
    await nextTick();
    await advance(120_000);
    expect(probes()).toBe(2);

    await block();
    await advance(4999);
    expect(probes()).toBe(2);
    await advance(1);
    expect(probes()).toBe(3);
  });
});

describe("probe result", () => {
  it("server unreachable: no page reload, the banner stays", async () => {
    unreachable();
    const reload = vi.fn();
    stops.push(onReconnect(reload));
    start();
    await block();

    await advance(15_000);

    expect(probes()).toBe(2);
    expect(reload).not.toHaveBeenCalled();
    expect(writesBlocked.value).toBe(true);
  });

  it("server reachable: the registered reloads run once and probing ends", async () => {
    reachable();
    const reload = vi.fn(async () => {
      await request("get", "/pantry");
    });
    stops.push(onReconnect(reload));
    start();
    await block();

    await advance(5000);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(writesBlocked.value).toBe(false);
    await advance(120_000);
    expect(probes()).toBe(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("server reachable without a registered reload: the banner goes away", async () => {
    reachable();
    start();
    await block();

    await advance(5000);

    expect(probes()).toBe(1);
    expect(isOffline.value).toBe(false);
    expect(writesBlocked.value).toBe(false);
  });

  it("server comes back later: the banner goes away at the next probe", async () => {
    unreachable();
    start();
    await block();
    await advance(5000);
    expect(writesBlocked.value).toBe(true);

    reachable();
    await advance(10_000);

    expect(writesBlocked.value).toBe(false);
  });

  it("a page showing the local copy with isOffline false is probed and reloaded", async () => {
    reachable();
    const since = showLocalCopy();
    const reload = vi.fn(() => {
      since.value = null;
    });
    stops.push(onReconnect(reload));
    start();
    await nextTick();
    expect(isOffline.value).toBe(false);
    expect(writesBlocked.value).toBe(true);

    await advance(5000);

    expect(probes()).toBe(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(writesBlocked.value).toBe(false);
    await advance(120_000);
    expect(probes()).toBe(1);
  });
});

describe.each([502, 503, 504])("probe answered with HTTP %i", (status) => {
  it("counts as not reachable: no reload, writes stay blocked until a 200", async () => {
    proxyError(status);
    const reload = vi.fn();
    stops.push(onReconnect(reload));
    start();
    await block();

    await advance(5000);

    expect(probes()).toBe(1);
    expect(reload).not.toHaveBeenCalled();
    expect(writesBlocked.value).toBe(true);

    reachable();
    await advance(30_000);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(writesBlocked.value).toBe(false);
  });

  it("without a registered reload: writes stay blocked until a 200", async () => {
    proxyError(status);
    start();
    await block();

    await advance(5000);

    expect(probes()).toBe(1);
    expect(writesBlocked.value).toBe(true);

    // Probing goes on while the proxy keeps answering for the server.
    await advance(30_000);
    expect(probes()).toBeGreaterThan(1);
    expect(writesBlocked.value).toBe(true);

    reachable();
    await advance(30_000);

    expect(writesBlocked.value).toBe(false);
  });
});

describe("hidden page", () => {
  it("does not probe while hidden", async () => {
    unreachable();
    const { page } = start(fakePage("hidden"));
    await block();
    await advance(120_000);
    expect(probes()).toBe(0);

    page.show("visible");
    await advance(0);

    expect(probes()).toBe(1);
  });

  it("stops probing when hidden and probes at once when visible again", async () => {
    unreachable();
    const { page } = start();
    await block();
    await advance(5000);
    expect(probes()).toBe(1);

    page.show("hidden");
    await advance(120_000);
    expect(probes()).toBe(1);

    page.show("visible");
    await advance(0);
    expect(probes()).toBe(2);

    // The schedule goes on: not right away, but within the cap.
    await advance(4999);
    expect(probes()).toBe(2);
    await advance(25_001);
    expect(probes()).toBeGreaterThanOrEqual(3);
  });

  it("becoming visible while not blocked does not probe", async () => {
    unreachable();
    const { page } = start();
    page.show("hidden");
    page.show("visible");
    await advance(0);
    expect(probes()).toBe(0);

    await block();
    await advance(5000);

    expect(probes()).toBe(1);
  });
});

describe("no overlapping probes", () => {
  it("waits for a pending probe, also when the page becomes visible", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const { page } = start();
    await block();
    await advance(5000);
    expect(probes()).toBe(1);

    await advance(120_000);
    page.show("hidden");
    page.show("visible");
    await advance(0);

    expect(probes()).toBe(1);
  });

  it("waits for a pending reload run", async () => {
    reachable();
    showLocalCopy();
    const reload = vi.fn(() => new Promise<void>(() => {}));
    stops.push(onReconnect(reload));
    const { page } = start();
    await nextTick();
    await advance(5000);
    expect(reload).toHaveBeenCalledTimes(1);

    await advance(120_000);
    page.show("hidden");
    page.show("visible");
    await advance(0);

    expect(probes()).toBe(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("stop", () => {
  it("ends probing and ignores visibility changes", async () => {
    unreachable();
    const { page, stop } = start();
    await block();
    await advance(5000);
    expect(probes()).toBe(1);

    stop();
    await advance(120_000);
    page.show("hidden");
    page.show("visible");
    await advance(0);

    expect(probes()).toBe(1);
  });
});
