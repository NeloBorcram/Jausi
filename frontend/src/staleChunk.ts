// A tab that stays open while the server gets a new build still runs the old script. The
// lazily loaded page files of that build are gone, so a move to another page fails.
// A full page load fetches the new files.
const MARKER_KEY = "jausi.staleChunkReload";
const WINDOW_MS = 10_000;
const MESSAGES = [
  "Failed to fetch dynamically imported module",
  "Importing a module script failed",
  "error loading dynamically imported module",
];

export function isChunkLoadError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  if (name === "ChunkLoadError") return true;
  return (
    typeof message === "string" && MESSAGES.some((m) => message.includes(m))
  );
}

function readMarker(storage: Storage): number | null {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(MARKER_KEY) ?? "null");
    return typeof parsed === "number" ? parsed : null;
  } catch {
    return null;
  }
}

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** A page loaded and showed: a later failure may load afresh again. */
export function clearStaleChunkMarker(
  storage: Storage | null = sessionStore(),
) {
  try {
    storage?.removeItem(MARKER_KEY);
  } catch {
    // Without storage there is no marker either.
  }
}

/**
 * Loads the target with a full page load, at most once per ten seconds, whatever the target
 * (no reload loop, also when the target changes). The marker stays until a navigation
 * succeeds. Returns whether the load was started; false means: handle the error as usual.
 */
export function reloadForStaleChunk(
  target: string,
  options: {
    storage?: Storage;
    now?: () => number;
    assign?: (url: string) => void;
  } = {},
): boolean {
  const now = (options.now ?? Date.now)();
  const assign = options.assign ?? ((url) => window.location.assign(url));
  const storage = options.storage ?? sessionStore();
  // Without a marker the guard cannot work, so no automatic load.
  if (storage === null) return false;
  const last = readMarker(storage);
  if (last !== null && now - last < WINDOW_MS) return false;
  try {
    storage.setItem(MARKER_KEY, JSON.stringify(now));
  } catch {
    return false;
  }
  assign(target);
  return true;
}
