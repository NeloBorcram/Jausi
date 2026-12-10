import { describe, expect, it } from "vitest";
import openapi from "../../../api/openapi.yaml?raw";
import { defaultLocale, errorText, fieldErrorText, i18n, locales } from ".";
import de from "./locales/de.json";

// Confirmation of ADR-0006: every text used in the UI exists in the German file.

const sources = import.meta.glob<string>(
  ["../**/*.{ts,vue}", "!../**/*.test.ts", "!../**/*.d.ts"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);

function lookup(key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      de,
    );
}

function usedKeys(): Map<string, string> {
  const found = new Map<string, string>();
  const patterns = [
    /\bt\(\s*["'`]([\w.]+)["'`]/g, // t("..."), $t("..."), i18n.global.t("...")
    /\btitleKey:\s*["'`]([\w.]+)["'`]/g, // route meta
  ];
  for (const [file, text] of Object.entries(sources)) {
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) found.set(match[1]!, file);
    }
  }
  return found;
}

function enumOf(property: string): string[] {
  const match = openapi.match(
    new RegExp(
      `\\b${property}:\\s*\\n\\s*type: string\\s*\\n\\s*enum: \\[([^\\]]+)\\]`,
    ),
  );
  expect(match, `enum of ${property} in openapi.yaml`).not.toBeNull();
  return match![1]!.split(",").map((value) => value.trim());
}

describe("offline texts (US-30)", () => {
  const texts = JSON.stringify(de);
  const legal = import.meta.glob<string>("../legal/*.md", {
    query: "?raw",
    import: "default",
    eager: true,
  });

  it.each([
    "Keine Verbindung",
    "Offline – keine Verbindung, nur lesen. Erklärung anzeigen",
    "Nur lesen",
    "Änderungen sind möglich, sobald die Verbindung wieder besteht.",
    "Stand: {",
    "Ohne Verbindung nicht möglich.",
    "Wieder verbunden",
    "Nicht gespeichert – keine Verbindung.",
    "Nicht hinzugefügt – keine Verbindung.",
    "Nicht gelöscht – keine Verbindung.",
    "Nicht wiederhergestellt – keine Verbindung.",
    "Nicht angemeldet – keine Verbindung.",
    "Konto nicht angelegt – keine Verbindung.",
    "Keine Verbindung. Hier ist noch nichts gespeichert.",
  ])("the language file has '%s'", (text) => {
    expect(texts).toContain(text);
  });

  it("says 'Verbindung', never 'Internetverbindung', and has no 'Stand vom' headline", () => {
    expect(texts).not.toContain("Internetverbindung");
    expect(texts).not.toContain("Offline – Stand vom");
    expect(Object.keys(legal).length).toBeGreaterThan(0);
    for (const text of Object.values(legal)) {
      expect(text).not.toContain("Internetverbindung");
    }
  });
});

describe("i18n", () => {
  it("uses German as default and fallback", () => {
    expect(defaultLocale).toBe("de");
    expect(locales).toContain("de");
    expect(i18n.global.locale.value).toBe("de");
  });

  it("finds the source files it checks", () => {
    expect(Object.keys(sources)).toContain("../App.vue");
    expect(usedKeys().size).toBeGreaterThan(10);
  });

  it("has a German text for every key used in src/", () => {
    for (const [key, file] of usedKeys()) {
      expect(typeof lookup(key), `${key} in ${file}`).toBe("string");
    }
  });

  it.each(["code", "reason"])(
    "has a German text for every error %s in openapi.yaml",
    (property) => {
      const values = enumOf(property);
      expect(values.length).toBeGreaterThan(0);
      for (const value of values) {
        expect(typeof lookup(`errors.${property}.${value}`), value).toBe(
          "string",
        );
      }
    },
  );

  it("has no hard-coded user-visible text in templates", () => {
    for (const [file, text] of Object.entries(sources)) {
      if (!file.endsWith(".vue")) continue;
      const template = text.match(/<template>([\s\S]*)<\/template>/)?.[1] ?? "";
      const visible = template
        .replace(/\{\{[\s\S]*?\}\}/g, "")
        .replace(/<[^>]*>/g, "")
        .trim();
      expect(visible, `text in ${file}`).toBe("");
      expect(
        template.match(/\s(alt|title|aria-label|placeholder)="[^"]+"/g),
        `attributes in ${file}`,
      ).toBeNull();
    }
  });

  it("translates API error codes in the UI layer", () => {
    expect(errorText({ kind: "offline" })).toBe("Keine Verbindung");
    expect(
      errorText({ kind: "error", error: { code: "LOGIN_FAILED", fields: [] } }),
    ).toBe("E-Mail oder Passwort falsch");
    expect(
      errorText({
        kind: "error",
        error: { code: "SOMETHING_NEW" as never, fields: [] },
      }),
    ).toBe(de.errors.code.UNKNOWN);
    expect(
      fieldErrorText({ field: "password", reason: "WRONG_PASSWORD" }),
    ).toBe("Passwort: Passwort falsch");
  });
});
