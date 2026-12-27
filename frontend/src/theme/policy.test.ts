import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  explicitTheme,
  initializeTheme,
  parseThemePolicy,
  refreshThemePolicy,
  selectedTheme,
  setTheme,
  setThemePolicy,
  themePolicyStorageKey,
  themeStorageKey,
} from "./preferences";

const defaults = { theme: null, mode: "DEFAULT", revision: 0 } as const;

let values: Map<string, string>;
let dataset: Record<string, string>;
beforeEach(() => {
  values = new Map();
  dataset = {};
  vi.stubGlobal("document", { documentElement: { dataset } });
  vi.stubGlobal("location", { hostname: "app.jausi.at" });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  initializeTheme();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("instance appearance policy", () => {
  it("uses the chosen default only for an unset personal choice", () => {
    expect(selectedTheme.value).toBe("elegant");
    expect(explicitTheme.value).toBeNull();
    setThemePolicy({ theme: "classic", mode: "DEFAULT", revision: 1 });
    expect(selectedTheme.value).toBe("classic");
    setTheme("dark");
    expect(dataset.theme).toBe("dark");
    setThemePolicy({ theme: "light", mode: "DEFAULT", revision: 2 });
    expect(selectedTheme.value).toBe("dark");
    setTheme("default");
    expect(selectedTheme.value).toBe("light");
    expect(values.has(themeStorageKey)).toBe(false);
  });

  it("enforces appearance without destroying the explicit device choice", () => {
    setTheme("dark");
    setThemePolicy({ theme: "light", mode: "ENFORCED", revision: 1 });
    expect(selectedTheme.value).toBe("light");
    expect(explicitTheme.value).toBe("dark");
    expect(values.get(themeStorageKey)).toBe("dark");
    setTheme("classic");
    expect(selectedTheme.value).toBe("light");
    expect(values.get(themeStorageKey)).toBe("dark");
    initializeTheme();
    expect(selectedTheme.value).toBe("light");
    setThemePolicy({ theme: "light", mode: "DEFAULT", revision: 2 });
    expect(selectedTheme.value).toBe("dark");
    expect(dataset.theme).toBe("dark");
  });

  it("stores an explicit original theme even when it equals the prior default", () => {
    setThemePolicy({ theme: "classic", mode: "DEFAULT", revision: 1 });
    setTheme("classic");
    setThemePolicy({ theme: "dark", mode: "DEFAULT", revision: 2 });
    expect(values.get(themeStorageKey)).toBe("classic");
    expect(selectedTheme.value).toBe("classic");
  });

  it("validates public policy and handles malformed or stale responses safely", () => {
    for (const invalid of [
      null,
      {},
      { theme: null, mode: "ENFORCED", revision: 1 },
      { theme: "purple", mode: "DEFAULT", revision: 1 },
      { theme: "dark", mode: "NO", revision: 1 },
      { theme: "dark", mode: "DEFAULT", revision: -1 },
      { theme: "dark", mode: "DEFAULT", revision: 1.5 },
    ]) {
      expect(parseThemePolicy(invalid)).toBeNull();
    }
    setThemePolicy({ theme: "dark", mode: "ENFORCED", revision: 2 });
    expect(setThemePolicy(defaults)).toBe(false);
    expect(selectedTheme.value).toBe("dark");
    values.set(themePolicyStorageKey, "malformed");
    initializeTheme();
    expect(selectedTheme.value).toBe("elegant");
  });

  it("keeps enforcement during an outage, but releases it on rollback to an older API", async () => {
    setTheme("dark");
    setThemePolicy({ theme: "light", mode: "ENFORCED", revision: 1 });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await refreshThemePolicy(true);
    expect(selectedTheme.value).toBe("light");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 503 }),
    );
    await refreshThemePolicy(true);
    expect(selectedTheme.value).toBe("light");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 404 }),
    );
    await refreshThemePolicy(true);
    expect(selectedTheme.value).toBe("dark");
    expect(values.get(themeStorageKey)).toBe("dark");
    expect(JSON.parse(values.get(themePolicyStorageKey)!)).toEqual(defaults);
  });

  it("applies current policy when browser storage is blocked", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", {
      getItem: blocked,
      setItem: blocked,
      removeItem: blocked,
    });
    initializeTheme();
    setThemePolicy({ theme: "system", mode: "DEFAULT", revision: 1 });
    expect(selectedTheme.value).toBe("system");
    setTheme("dark");
    expect(selectedTheme.value).toBe("dark");
  });
});
