import { ref } from "vue";
import type { ApiResult } from "./client";

const invalidated: ApiResult<never> = {
  ok: false,
  kind: "error",
  status: 409,
  error: { code: "CONFLICT", fields: [] },
};

/** Bounded, clone-on-read, generation-guarded memory only. No HTTP or storage cache. */
export function createReadCache(now = Date.now, limit = 64) {
  const values = new Map<string, { expires: number; value: unknown }>();
  const pending = new Map<string, Promise<ApiResult<unknown>>>();
  let generation = 0;

  function clear(): void {
    generation++;
    values.clear();
    pending.clear();
  }

  function peek<T>(key: string): ApiResult<T> | null {
    const existing = values.get(key);
    if (!existing || existing.expires <= now()) return null;
    return { ok: true, data: structuredClone(existing.value) as T };
  }

  async function read<T>(
    key: string,
    ttl: number,
    load: () => Promise<ApiResult<T>>,
    force = false,
  ): Promise<ApiResult<T>> {
    if (!force) {
      const existing = peek<T>(key);
      if (existing) return existing;
    }
    if (force) values.delete(key);
    const active = pending.get(key);
    if (active) {
      const joined = generation;
      const result = await active;
      return joined === generation || !result.ok
        ? (structuredClone(result) as ApiResult<T>)
        : invalidated;
    }
    const started = generation;
    const run = (async (): Promise<ApiResult<T>> => {
      const result = await load();
      if (started !== generation) return result.ok ? invalidated : result;
      if (result.ok) {
        values.delete(key);
        if (values.size >= limit) values.delete(values.keys().next().value!);
        values.set(key, {
          expires: now() + ttl,
          value: structuredClone(result.data),
        });
      }
      return result;
    })();
    pending.set(key, run);
    try {
      const result = await run;
      return started === generation || !result.ok
        ? structuredClone(result)
        : invalidated;
    } finally {
      if (pending.get(key) === run) pending.delete(key);
    }
  }

  return { read, peek, clear };
}

export const personalReads = createReadCache();
export const catalogReads = createReadCache(Date.now, 32);
export const featureContextRevision = ref(0);

export function invalidateSessionReads(): void {
  personalReads.clear();
  catalogReads.clear();
  featureContextRevision.value++;
}

/** Even an uncertain mutation must not leave earlier read results authoritative. */
export function invalidateAfterMutation(path: string): void {
  personalReads.clear();
  if (path.includes("catalog") || path.startsWith("/admin/ingredients")) {
    catalogReads.clear();
  }
  if (
    path === "/session" ||
    path === "/account" ||
    path === "/account/preferences" ||
    path === "/account/feature-preferences" ||
    path.startsWith("/auth/") ||
    path.startsWith("/admin/") ||
    path.startsWith("/v1/integration-tokens")
  ) {
    featureContextRevision.value++;
    signalChange("invalidate");
  } else signalChange("reads");
}

// Signal only that presentation hints changed, never identities or feature values.
let channel: BroadcastChannel | null = null;
function featureChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined")
    return null;
  try {
    if (!channel) {
      channel = new BroadcastChannel("jausi-feature-context");
      channel.onmessage = (event) => {
        if (event.data === "invalidate" || event.data === "reads") {
          personalReads.clear();
          catalogReads.clear();
          if (event.data === "invalidate") featureContextRevision.value++;
        }
      };
    }
    return channel;
  } catch {
    return null;
  }
}
function signalChange(kind: "invalidate" | "reads"): void {
  featureChannel()?.postMessage(kind);
}
export function listenForFeatureChanges(): void {
  featureChannel();
}
