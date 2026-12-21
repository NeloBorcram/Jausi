import { describe, expect, it, vi } from "vitest";
import {
  clearStaleChunkMarker,
  isChunkLoadError,
  reloadForStaleChunk,
} from "./staleChunk";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  } as unknown as Storage;
}

describe("isChunkLoadError", () => {
  it("recognises the browser messages and the name", () => {
    expect(
      isChunkLoadError(
        new TypeError("Failed to fetch dynamically imported module: x"),
      ),
    ).toBe(true);
    expect(
      isChunkLoadError(new Error("Importing a module script failed.")),
    ).toBe(true);
    expect(
      isChunkLoadError(new Error("error loading dynamically imported module")),
    ).toBe(true);
    const named = new Error("x");
    named.name = "ChunkLoadError";
    expect(isChunkLoadError(named)).toBe(true);
  });
  it("ignores other errors", () => {
    expect(isChunkLoadError(new Error("boom"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(
      isChunkLoadError("Failed to fetch dynamically imported module"),
    ).toBe(false);
  });
});

describe("reloadForStaleChunk", () => {
  it("loads once per target within ten seconds", () => {
    const storage = memoryStorage();
    const assign = vi.fn();
    let t = 1000;
    const o = { storage, assign, now: () => t };
    expect(reloadForStaleChunk("/login", o)).toBe(true);
    expect(reloadForStaleChunk("/login", o)).toBe(false);
    expect(assign).toHaveBeenCalledTimes(1);
    t += 10_000;
    expect(reloadForStaleChunk("/login", o)).toBe(true);
    expect(assign).toHaveBeenCalledTimes(2);
  });
  it("also blocks a different target within the window", () => {
    const o = { storage: memoryStorage(), assign: vi.fn(), now: () => 5 };
    expect(reloadForStaleChunk("/a", o)).toBe(true);
    expect(reloadForStaleChunk("/b", o)).toBe(false);
  });
  it("allows a new load after the marker is cleared", () => {
    const storage = memoryStorage();
    const o = { storage, assign: vi.fn(), now: () => 5 };
    expect(reloadForStaleChunk("/a", o)).toBe(true);
    clearStaleChunkMarker(storage);
    expect(reloadForStaleChunk("/b", o)).toBe(true);
  });
});
