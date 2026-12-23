import { describe, expect, it } from "vitest";

// A misspelled or removed CSS variable fails silently: the browser drops the whole
// declaration. So every variable used without a fallback must be set somewhere in src/.
const sources = import.meta.glob<string>(["./**/*.vue", "./style.css"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const scripts = import.meta.glob<string>(["./**/*.ts", "!./**/*.test.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("CSS variables", () => {
  const all = Object.values({ ...sources, ...scripts }).join("\n");
  // "--name: value" in CSS, "--name": value or setProperty("--name", ...) in scripts.
  const defined = new Set(
    [...all.matchAll(/(--[a-z][\w-]*)["']?\s*[:,]/g)].map((m) => m[1]!),
  );

  it("every variable used without a fallback is set", () => {
    const missing: string[] = [];
    let used = 0;
    for (const [file, text] of Object.entries(sources)) {
      for (const [, name] of text.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)) {
        used += 1;
        if (!defined.has(name!)) missing.push(`${name} in ${file}`);
      }
    }
    expect(used, "finds the variables it checks").toBeGreaterThan(50);
    expect(missing).toEqual([]);
  });
});
