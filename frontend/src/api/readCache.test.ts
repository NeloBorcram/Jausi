import { describe, expect, it, vi } from "vitest";
import { createReadCache } from "./readCache";
import type { ApiResult } from "./client";

describe("bounded in-memory read cache", () => {
  it("deduplicates in flight reads, clones data and renews after TTL", async () => {
    let now = 0;
    const cache = createReadCache(() => now);
    const read = vi
      .fn<() => Promise<ApiResult<number[]>>>()
      .mockResolvedValue({ ok: true, data: [1] });
    const first = await Promise.all([
      cache.read("a", 30, read),
      cache.read("a", 30, read),
    ]);
    expect(read).toHaveBeenCalledTimes(1);
    if (first[0].ok) first[0].data.push(2);
    expect(await cache.read("a", 30, read)).toEqual({ ok: true, data: [1] });
    now = 30;
    await cache.read("a", 30, read);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("never caches failures or an answer that predates invalidation", async () => {
    const cache = createReadCache();
    let done!: (value: ApiResult<string>) => void;
    const read = vi
      .fn<() => Promise<ApiResult<string>>>()
      .mockReturnValueOnce(
        new Promise((resolve) => {
          done = resolve;
        }),
      )
      .mockResolvedValueOnce({ ok: false, kind: "offline" })
      .mockResolvedValueOnce({ ok: true, data: "fresh" });
    const first = cache.read("a", 30, read);
    cache.clear();
    done({ ok: true, data: "old" });
    await first;
    expect(await cache.read("a", 30, read)).toEqual({
      ok: false,
      kind: "offline",
    });
    expect(await cache.read("a", 30, read)).toEqual({
      ok: true,
      data: "fresh",
    });
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("drops a warm entry when an explicit reload is rejected", async () => {
    const cache = createReadCache(() => 0);
    const read = vi
      .fn<() => Promise<ApiResult<string>>>()
      .mockResolvedValueOnce({ ok: true, data: "old" })
      .mockResolvedValueOnce({ ok: false, kind: "offline" });
    await cache.read("a", 30, read);
    await cache.read("a", 30, read, true);
    expect(cache.peek("a")).toBeNull();
  });

  it("separates scopes and bounds the number of entries", async () => {
    const cache = createReadCache(() => 0, 2);
    const read = vi
      .fn<() => Promise<ApiResult<string>>>()
      .mockResolvedValue({ ok: true, data: "ok" });
    for (const key of ["42:de", "42:en", "99:de", "42:de"])
      await cache.read(key, 30, read);
    expect(read).toHaveBeenCalledTimes(4);
  });
});
