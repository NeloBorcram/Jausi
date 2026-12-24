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
  vi.unstubAllGlobals();
  selectedTheme.value = "classic";
});

describe("device appearance preference", () => {
  it("defaults to exactly the original theme without an attribute", () => {
    const { dataset } = setup();
    initializeTheme();
    expect(selectedTheme.value).toBe("classic");
    expect(dataset).toEqual({});
  });

  it("accepts only the five supported themes", () => {
    for (const theme of themes) expect(normalizeTheme(theme)).toBe(theme);
    for (const invalid of ["", "system", "dark;classic", null, 2, {}])
      expect(normalizeTheme(invalid)).toBe("classic");
  });

  it("persists and restores each alternative; resetting leaves other preferences alone", () => {
    const { dataset, values } = setup();
    for (const theme of themes.slice(1)) {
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
