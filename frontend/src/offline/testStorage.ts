import type { OfflineStorage } from "./offlineCache";

/** In-memory storage for tests; `data` is exposed so tests can corrupt or inspect it. */
export function memoryStorage(): OfflineStorage & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

/** Storage whose every call throws, like a blocked or full browser storage. */
export function throwingStorage(): OfflineStorage {
  const fail = (): never => {
    throw new Error("storage unavailable");
  };
  return { getItem: fail, setItem: fail, removeItem: fail };
}
