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
    '"offline":"Offline"',
    "Offline – nur lesen. Erklärung anzeigen",
    "Offline – nur lesen",
    "Offline heißt: keine Verbindung zum Server. Du kannst alles lesen, aber nichts ändern.",
    "Stand: {",
    "Offline: Speichern ist gerade nicht möglich.",
    "Wieder verbunden",
    "Nicht gespeichert – offline.",
    "Nicht hinzugefügt – offline.",
    "Nicht gelöscht – offline.",
    "Nicht wiederhergestellt – offline.",
    "Nicht angemeldet – offline.",
    "Konto nicht angelegt – offline.",
    "Offline: Hier ist noch nichts gespeichert.",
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

describe("one term 'Offline' (#165 follow-up)", () => {
  const offline = (de as Record<string, unknown>).offline as Record<
    string,
    unknown
  >;
  const flat = (value: unknown): string[] =>
    typeof value === "string"
      ? [value]
      : Object.values(value as Record<string, unknown>).flatMap(flat);

  it("no offline text says 'Keine Verbindung' or 'nur mit Verbindung'", () => {
    const texts = [
      ...flat(offline),
      (de as { status: { offline: string } }).status.offline,
    ];
    for (const text of texts) {
      expect(text).not.toMatch(/keine Verbindung\b(?! zum Server)/i);
      expect(text).not.toContain("nur mit Verbindung");
      expect(text).not.toContain("Ohne Verbindung");
    }
  });

  it("the badge reads 'Offline' at every width and its name starts with it", () => {
    expect((de as { status: { offline: string } }).status.offline).toBe(
      "Offline",
    );
    expect(offline.badgeShort).toBe("Offline");
    expect(offline.badgeLabel).toBe("Offline – nur lesen. Erklärung anzeigen");
  });

  it("the popover title and the page hints name 'Offline'", () => {
    for (const key of [
      "readOnlyTitle",
      "writeBlocked",
      "archiveBlocked",
      "recipeBlocked",
      "nothingStored",
      "editNeedsConnection",
    ]) {
      expect(offline[key], key).toMatch(/^Offline\b/);
    }
  });

  it("the explanation says what offline means: no server, read yes, change no", () => {
    expect(offline.explanation).toMatch(/keine Verbindung zum Server/);
    expect(offline.explanation).toMatch(/lesen/);
    expect(offline.explanation).toMatch(/nichts ändern/);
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
    expect(errorText({ kind: "offline" })).toBe("Offline");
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
