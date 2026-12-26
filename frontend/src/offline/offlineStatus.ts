import { computed, onUnmounted, ref, watch, watchEffect, type Ref } from "vue";
import { finishPendingLogout, hasPendingLogout } from "../account/useSession";
import {
  connectionChanged,
  isOffline,
  request,
  UNREACHABLE_STATUS,
} from "../api/client";
import { isUnreachable, lastSavedAt } from "./offlineCache";

/**
 * The one offline notice of the app (US-30): the header badge, shown while the server is
 * unreachable or the current page shows the local copy. Write actions are blocked as long as
 * it is shown.
 */

/** Time of the local copy the current page shows; null when the page shows live data. */
const pageSince = ref<Date | null>(null);
/** Time of the last copy shown since the connection was lost; kept for pages without data. */
const lastSince = ref<Date | null>(null);
let owner: symbol | null = null;
/**
 * Keeps the offline state while a probe is pending: request() clears isOffline on any
 * response, also on a proxy error that the probe then counts as unreachable.
 */
const heldOffline = ref(false);
const offlineShown = computed(() => isOffline.value || heldOffline.value);

watch(offlineShown, (offline) => {
  if (!offline) lastSince.value = null;
});

/** true while changes are not possible: no connection or the page shows the local copy. */
export const writesBlocked = computed(
  () => offlineShown.value || pageSince.value !== null,
);

/**
 * Time of the local copy named by the badge's explanation; null when there is none. Offline
 * on a page still showing live data, that data is the copy written last.
 */
export const copySince = computed(
  () =>
    pageSince.value ??
    (offlineShown.value ? (lastSince.value ?? lastSavedAt.value) : null),
);

/** For pages that may show the local copy: reports its time to the badge while mounted. */
export function useOfflineCopy(since: () => Date | null): void {
  const me = Symbol("page");
  owner = me;
  watchEffect(() => {
    const value = since();
    if (owner !== me) return;
    pageSince.value = value;
    if (value !== null) lastSince.value = value;
  });
  onUnmounted(() => {
    if (owner !== me) return;
    owner = null;
    pageSince.value = null;
  });
}

/**
 * For a form without anything to reload: true after it failed without a connection, until
 * the next attempt or the reconnect.
 */
export function useFailedUntilReconnect(): Ref<boolean> {
  const failed = ref(false);
  watch(writesBlocked, (blocked) => {
    if (!blocked) failed.value = false;
  });
  return failed;
}

/** Reloads of the mounted pages, run when the server may be reachable again. */
const reloads = new Set<() => void | Promise<void>>();

/**
 * Back online: the pages reload their data, which also tells whether the server answers.
 * Without a page reload one light request does that, so the badge goes only when the server
 * is reachable again (isOffline is set by every request).
 */
async function reconnect(): Promise<void> {
  // A deferred logout must reach the server before fetching account data again.
  if (hasPendingLogout()) {
    await finishPendingLogout();
    return;
  }
  if (reloads.size === 0) {
    await request("get", "/session");
    return;
  }
  await runReloads();
}

async function runReloads(): Promise<void> {
  await Promise.allSettled([...reloads].map(async (reload) => reload()));
}

/**
 * Follows the browser's `offline`/`online` events on the target (the window in the app):
 * the badge follows the connection without a page change. Returns a function that stops it.
 */
export function listenForConnectionChanges(
  target: Pick<EventTarget, "addEventListener" | "removeEventListener">,
): () => void {
  const offline = () => {
    connectionChanged();
    isOffline.value = true;
  };
  const online = () => {
    // Older reconnect attempts still pending no longer decide the badge; this one does.
    connectionChanged();
    void reconnect();
  };
  target.addEventListener("offline", offline);
  target.addEventListener("online", online);
  return () => {
    target.removeEventListener("offline", offline);
    target.removeEventListener("online", online);
  };
}

/** Registers a reload for the current page, run when the server may be reachable again. */
export function onReconnect(reload: () => void | Promise<void>): () => void {
  const entry = () => reload();
  reloads.add(entry);
  return () => {
    reloads.delete(entry);
  };
}

/** Number of running recheckWhileBlocked loops; while one runs, it probes a blocked app. */
let activeRechecks = 0;

const FIRST_PROBE_MS = 5_000;
const MAX_PROBE_MS = 30_000;

/**
 * While writes are blocked and the page is visible, probes the server so the badge goes
 * away without a user action, e.g. after a server restart with the browser staying online.
 * The delay doubles up to a cap and counts from the end of the previous probe.
 * Returns a function that stops it.
 */
export function recheckWhileBlocked(
  page: Pick<
    Document,
    "visibilityState" | "addEventListener" | "removeEventListener"
  >,
): () => void {
  let delay = FIRST_PROBE_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let probing = false;
  let stopped = false;
  activeRechecks++;

  function cancel(): void {
    clearTimeout(timer);
    timer = undefined;
  }

  /** Plans or cancels the next probe; a running probe calls this again when it is done. */
  function update(): void {
    if (stopped || probing) return;
    if (!writesBlocked.value) {
      cancel();
      delay = FIRST_PROBE_MS;
    } else if (page.visibilityState !== "visible") {
      cancel();
    } else if (timer === undefined) {
      timer = setTimeout(() => void probe(), delay);
      delay = Math.min(delay * 2, MAX_PROBE_MS);
    }
  }

  async function probe(): Promise<void> {
    cancel();
    probing = true;
    try {
      heldOffline.value = isOffline.value;
      if (hasPendingLogout()) {
        await finishPendingLogout();
        return;
      }
      const result = await request("get", "/session");
      // The pages reload only when the server answered, not a proxy in its place.
      const reached = !isUnreachable(result);
      if (!reached) isOffline.value = true;
      heldOffline.value = false;
      if (!stopped && reached) await runReloads();
    } finally {
      heldOffline.value = false;
      probing = false;
      update();
    }
  }

  function visibilityChanged(): void {
    const visibleAgain = page.visibilityState === "visible";
    if (!visibleAgain || !writesBlocked.value) return update();
    delay = FIRST_PROBE_MS;
    if (!probing) void probe();
  }

  page.addEventListener("visibilitychange", visibilityChanged);
  const unwatch = watch(writesBlocked, update, { immediate: true });
  return () => {
    if (!stopped) activeRechecks--;
    stopped = true;
    cancel();
    unwatch();
    page.removeEventListener("visibilitychange", visibilityChanged);
  };
}

export const BACKGROUND_PROBE_MS = 30_000;

/**
 * Whether the server answers: GET /actuator/health needs no sign-in and does not touch the
 * session. A network error or a proxy answer (502/503/504) counts as unreachable.
 */
async function serverReachable(): Promise<boolean> {
  try {
    const response = await fetch("/actuator/health", {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return !UNREACHABLE_STATUS.has(response.status);
  } catch {
    return false;
  }
}

/**
 * While the page is visible, probes the server every 30 s, so an outage shows while the user
 * is editing, not only on save (#161). Pauses while recheckWhileBlocked already probes.
 * Returns a function that stops it.
 */
export function watchServerWhileVisible(
  page: Pick<
    Document,
    "visibilityState" | "addEventListener" | "removeEventListener"
  >,
): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  let probing = false;
  let stopped = false;

  async function probe(): Promise<void> {
    if (probing || (activeRechecks > 0 && writesBlocked.value)) return;
    probing = true;
    try {
      const reached = await serverReachable();
      if (!stopped) isOffline.value = !reached;
    } finally {
      probing = false;
    }
  }

  function update(): void {
    if (!stopped && page.visibilityState === "visible") {
      timer ??= setInterval(() => void probe(), BACKGROUND_PROBE_MS);
    } else {
      clearInterval(timer);
      timer = undefined;
    }
  }

  page.addEventListener("visibilitychange", update);
  update();
  return () => {
    stopped = true;
    update();
    page.removeEventListener("visibilitychange", update);
  };
}
