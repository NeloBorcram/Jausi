import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as i18nModule from ".";
import { i18n, locales } from ".";
import de from "./locales/de.json";

// Issue #180 part 1: English as second UI language with a switch on /login and /register.
// Contract for the implementation (all exported from "."):
// - detectLocale(stored, languages): stored choice ("de" | "en") wins; else the first browser
//   language decides (en* -> "en"); anything else -> "de". Mixed lists beyond the first entry
//   are left open on purpose.
// - initialLocale(): detectLocale(localStorage["jausi.locale"], navigator.languages).
// - setLocale(locale): switches vue-i18n, stores the choice under "jausi.locale" and sets
//   <html lang>.

const enFiles = import.meta.glob<Record<string, unknown>>("./locales/en.json", {
  eager: true,
  import: "default",
});
const en = Object.values(enFiles)[0];

type Locale = "de" | "en";
const api = i18nModule as unknown as {
  detectLocale?: (
    stored: string | null,
    languages: readonly string[],
  ) => Locale;
  initialLocale?: () => Locale;
  setLocale?: (locale: Locale) => void;
};

function flatten(node: unknown, prefix = ""): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (typeof value === "object" && value !== null) {
      for (const [k, v] of flatten(value, `${prefix}${key}.`)) result.set(k, v);
    } else result.set(`${prefix}${key}`, value as string);
  }
  return result;
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("English language file (#180)", () => {
  it("exists and is offered as a locale", () => {
    expect(en, "src/i18n/locales/en.json").toBeDefined();
    expect(locales).toEqual(["de", "en"]);
  });

  it("has every German key with a non-empty text, and no extra keys", () => {
    const deTexts = flatten(de);
    const enTexts = flatten(en ?? {});
    for (const key of deTexts.keys()) {
      expect(typeof enTexts.get(key), key).toBe("string");
      expect(enTexts.get(key)!.trim(), key).not.toBe("");
    }
    expect([...enTexts.keys()].filter((key) => !deTexts.has(key))).toEqual([]);
  });

  it("keeps the placeholders and plural forms of the German texts", () => {
    const enTexts = flatten(en ?? {});
    for (const [key, text] of flatten(de)) {
      const english = enTexts.get(key) ?? "";
      expect(placeholders(english), key).toEqual(placeholders(text));
      expect(english.split("|").length, `plural forms of ${key}`).toBe(
        text.split("|").length,
      );
    }
  });

  it("is really English, not a copy of German", () => {
    const enTexts = flatten(en ?? {});
    expect(enTexts.get("account.login")).toBe("Sign in");
    expect(enTexts.get("offline.readOnlyTitle")).not.toBe(
      de.offline.readOnlyTitle,
    );
  });
});

describe("language choice (#180)", () => {
  it.each<[string | null, string[], Locale]>([
    [null, [], "de"],
    [null, ["de-DE", "en"], "de"],
    [null, ["en-US", "de"], "en"],
    [null, ["en"], "en"],
    [null, ["en-GB"], "en"],
    [null, ["it"], "de"],
    ["de", ["en-US"], "de"],
    ["en", ["de-DE"], "en"],
    ["xx", ["en-US"], "en"],
    ["xx", ["fr"], "de"],
  ])("stored %s, browser %j -> %s", (stored, languages, expected) => {
    expect(api.detectLocale, "detectLocale").toBeTypeOf("function");
    expect(api.detectLocale!(stored, languages)).toBe(expected);
  });

  describe("with browser globals", () => {
    let store: Map<string, string>;
    beforeEach(() => {
      store = new Map();
      vi.stubGlobal("localStorage", {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      });
      vi.stubGlobal("document", { documentElement: { lang: "de" } });
      vi.stubGlobal("navigator", { languages: ["en-US"], language: "en-US" });
    });
    afterEach(() => {
      api.setLocale?.("de");
      vi.unstubAllGlobals();
      i18n.global.locale.value = "de";
    });

    it("uses the browser language without a stored choice", () => {
      expect(api.initialLocale, "initialLocale").toBeTypeOf("function");
      expect(api.initialLocale!()).toBe("en");
    });

    it("prefers the stored choice over the browser language", () => {
      store.set("jausi.locale", "de");
      expect(api.initialLocale!()).toBe("de");
    });

    it("switches texts, stores the choice and sets <html lang>", () => {
      expect(api.setLocale, "setLocale").toBeTypeOf("function");
      api.setLocale!("en");
      expect(i18n.global.locale.value).toBe("en");
      expect(i18n.global.t("account.login")).toBe("Sign in");
      expect(store.get("jausi.locale")).toBe("en");
      expect(document.documentElement.lang).toBe("en");
      api.setLocale!("de");
      expect(i18n.global.t("account.login")).toBe("Anmelden");
      expect(document.documentElement.lang).toBe("de");
      expect(store.get("jausi.locale")).toBe("de");
    });

    it("formats dates after the chosen language (Intl)", () => {
      api.setLocale!("en");
      const date = new Date(Date.UTC(2026, 11, 10, 12));
      expect(
        new Intl.DateTimeFormat(i18n.global.locale.value, {
          month: "long",
          timeZone: "UTC",
        }).format(date),
      ).toBe("December");
    });
  });
});
