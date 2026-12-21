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

interface Marker {
  target: string;
  at: number;
}

function readMarker(storage: Storage): Marker | null {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(MARKER_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null) return null;
    const { target, at } = parsed as Partial<Marker>;
    return typeof target === "string" && typeof at === "number"
      ? { target, at }
      : null;
  } catch {
    return null;
  }
}

/**
 * Loads the target with a full page load, at most once per target within ten seconds
 * (no reload loop). Returns whether the load was started; false means: handle the error
 * as usual.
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
  let storage: Storage | null = null;
  try {
    storage = options.storage ?? window.sessionStorage;
  } catch {
    storage = null;
  }
  // Without a marker the guard cannot work, so no automatic load.
  if (storage === null) return false;
  const last = readMarker(storage);
  if (last !== null && last.target === target && now - last.at < WINDOW_MS) {
    return false;
  }
  try {
    storage.setItem(MARKER_KEY, JSON.stringify({ target, at: now }));
  } catch {
    return false;
  }
  assign(target);
  return true;
}
