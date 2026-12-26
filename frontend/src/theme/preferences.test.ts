import { afterEach, describe, expect, it, vi } from "vitest";
import {
  initializeTheme,
  normalizeTheme,
  selectedTheme,
  setTheme,
  themeStorageKey,
  themes,
} from "./preferences";

function setup() {
  const values = new Map<string, string>([["jausi.locale", "en"]]);
  const dataset: Record<string, string> = {};
  vi.stubGlobal("document", { documentElement: { dataset } });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  return { values, dataset };
}

afterEach(() => {
  setTheme("classic");
  vi.unstubAllGlobals();
});

describe("device appearance preference", () => {
  it("defaults to exactly the original theme without an attribute", () => {
    const { dataset } = setup();
    initializeTheme();
    expect(selectedTheme.value).toBe("classic");
    expect(dataset).toEqual({});
  });

  it.each(["app.jausi.at", "app-staging.jausi.at"])(
    "defaults to Elegant on %s and remembers an explicit Classic choice",
    (hostname) => {
      const { dataset, values } = setup();
      vi.stubGlobal("location", { hostname });
      initializeTheme();
      expect(selectedTheme.value).toBe("elegant");
      expect(dataset.theme).toBe("elegant");

      setTheme("classic");
      expect(values.get(themeStorageKey)).toBe("classic");
      initializeTheme();
      expect(selectedTheme.value).toBe("classic");
      expect(dataset).toEqual({});

      values.set(themeStorageKey, "dark");
      initializeTheme();
      expect(selectedTheme.value).toBe("dark");
    },
  );

  it("accepts only the supported themes", () => {
    for (const theme of themes) expect(normalizeTheme(theme)).toBe(theme);
    for (const invalid of ["", "auto", "dark;classic", null, 2, {}])
      expect(normalizeTheme(invalid)).toBe("classic");
  });

  it("persists and restores each alternative; resetting leaves other preferences alone", () => {
    const { dataset, values } = setup();
    for (const theme of themes.filter(
      (theme) => theme !== "classic" && theme !== "system",
    )) {
      setTheme(theme);
      expect(dataset.theme).toBe(theme);
      expect(values.get(themeStorageKey)).toBe(theme);
      selectedTheme.value = "classic";
      initializeTheme();
      expect(selectedTheme.value).toBe(theme);
    }
    setTheme("classic");
    expect(dataset).toEqual({});
    expect(values.has(themeStorageKey)).toBe(false);
    expect(values.get("jausi.locale")).toBe("en");
  });

  it("falls back safely when the stored value is invalid", () => {
    const { dataset, values } = setup();
    values.set(themeStorageKey, "unrecognized");
    initializeTheme();
    expect(selectedTheme.value).toBe("classic");
    expect(dataset).toEqual({});
  });

  it("still works when storage is denied", () => {
    const { dataset } = setup();
    const denied = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", {
      getItem: denied,
      setItem: denied,
      removeItem: denied,
    });
    initializeTheme();
    expect(selectedTheme.value).toBe("classic");
    setTheme("dark");
    expect(dataset.theme).toBe("dark");
    setTheme("classic");
    expect(dataset).toEqual({});
  });
});

describe("optional system appearance", () => {
  function systemPreference(prefersDark: boolean) {
    const listeners = new Set<(event: { matches: boolean }) => void>();
    const media = {
      matches: prefersDark,
      addEventListener: vi.fn(
        (_event: string, listener: (event: { matches: boolean }) => void) =>
          listeners.add(listener),
      ),
      removeEventListener: vi.fn(
        (_event: string, listener: (event: { matches: boolean }) => void) =>
          listeners.delete(listener),
      ),
    };
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => media),
    );
    return {
      media,
      change(matches: boolean) {
        media.matches = matches;
        for (const listener of listeners) listener({ matches });
      },
    };
  }

  it("only follows OS preferences when explicitly selected", () => {
    const { dataset, values } = setup();
    const system = systemPreference(true);
    initializeTheme();
    expect(dataset).toEqual({});
    expect(system.media.addEventListener).not.toHaveBeenCalled();
    setTheme("system");
    expect(selectedTheme.value).toBe("system");
    expect(dataset.theme).toBe("dark");
    expect(values.get(themeStorageKey)).toBe("system");
    system.change(false);
    expect(dataset.theme).toBe("light");
    expect(selectedTheme.value).toBe("system");
    initializeTheme();
    expect(dataset.theme).toBe("light");
    expect(system.media.addEventListener).toHaveBeenCalledTimes(2);
    expect(system.media.removeEventListener).toHaveBeenCalledTimes(1);
    setTheme("elegant");
    system.change(true);
    expect(dataset.theme).toBe("elegant");
    expect(system.media.removeEventListener).toHaveBeenCalledTimes(2);
    setTheme("classic");
    expect(dataset).toEqual({});
  });

  it("restores the literal system choice on launch and listens for changes", () => {
    const { dataset, values } = setup();
    values.set(themeStorageKey, "system");
    const system = systemPreference(false);
    initializeTheme();
    expect(selectedTheme.value).toBe("system");
    expect(dataset.theme).toBe("light");
    system.change(true);
    expect(dataset.theme).toBe("dark");
    expect(values.get(themeStorageKey)).toBe("system");
  });

  it("falls back to the original appearance when matchMedia is unavailable", () => {
    const { dataset, values } = setup();
    vi.stubGlobal("matchMedia", undefined);
    setTheme("system");
    expect(selectedTheme.value).toBe("system");
    expect(dataset).toEqual({});
    expect(values.get(themeStorageKey)).toBe("system");
    vi.stubGlobal("matchMedia", () => {
      throw new Error("blocked");
    });
    initializeTheme();
    expect(dataset).toEqual({});
  });
});

describe("appearance labels", () => {
  it("defines a German and English name for every theme", async () => {
    const { default: de } = await import("../i18n/theme/de.json");
    const { default: en } = await import("../i18n/theme/en.json");
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
    for (const theme of themes) {
      expect(de[theme]).not.toBe("");
      expect(en[theme]).not.toBe("");
    }
  });
});
