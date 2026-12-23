import { describe, expect, it } from "vitest";

// One look for the whole app: colours, spacings, radii and font sizes come from fixed sets.
// The test reads the styles of all pages and components, no browser needed. It does not judge
// whether something looks good, only whether it uses the values of the rest of the app.
//
// It fails on a new value. Then use the nearest existing one (the message names it), or add
// the value here on purpose. The EXTRA lists hold what is outside the tokens today; they
// should only get shorter, so a value that is no longer used must be removed from them.

const files = import.meta.glob<string>("./**/*.{vue,css}", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Solid colours that are used without being a token in a :root or page scope. */
const EXTRA_COLORS: string[] = [
  "#2f5a0a",
  "#5a3300",
  "#5d4d70",
  "#5d5462",
  "#6b5a7d",
  "#6b6072",
  "#8a68b8",
  "#8f7fa6",
  "#b9adc2",
  "#c9b6e4",
  "#cdbfe0",
  "#d8c8ee",
  "#d9c8ec",
  "#d9c9ea",
  "#dccdea",
  "#dcebc8",
  "#e1f0cc",
  "#e3ecd5",
  "#e3f1cc",
  "#e4b5b0",
  "#e4d8ee",
  "#e4d8ef",
  "#e4d8f3",
  "#e6d9f1",
  "#eaf3dc",
  "#ece4ee",
  "#efe6f8",
  "#efe7f6",
  "#efe7f8",
  "#f0c48f",
  "#f0e9f7",
  "#f1e9f7",
  "#f3ecf8",
  "#f5f1f3",
  "#f6d5ac",
  "#f6effb",
  "#f6f0fb",
  "#fbe3c7",
  "#fbf8fd",
  "#fdf0e0",
  "#ffefa6",
  "#fff6d9",
];

/** Spacing steps in px (margin, padding, gap); negative values use the same steps. */
const SPACING = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28];
const EXTRA_SPACING: number[] = [
  1, 1.6, 2.4, 3, 3.2, 4.8, 5, 5.6, 6.4, 8.8, 9, 9.6, 10.4, 11.2, 15, 22, 26,
  36, 42, 44, 48, 50, 52, 56, 60, 62, 70, 72, 92,
];

/** Corner radii in px; 999 px and 50 % are pills and circles. */
const RADII = [0, 8, 10, 12, 14, 16, 20, 999];
const EXTRA_RADII: number[] = [2, 4, 9.6, 32];

/** Fixed font sizes in px; fluid sizes (clamp, calc) are not checked. */
const FONT_SIZES = [14, 15, 16, 17, 18, 20];
const EXTRA_FONT_SIZES: number[] = [
  11, 12, 12.8, 13, 13.6, 14.4, 15.2, 16.8, 22.4, 25.6, 26, 38,
];

type Use = { value: string; file: string };

const styles = Object.entries(files).map(([file, source]) => {
  const css = file.endsWith(".vue")
    ? [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
        .map((match) => match[1])
        .join("\n")
    : source;
  return { file, css: css!.replace(/\/\*[\s\S]*?\*\//g, "") };
});

const TOKEN = /(--[\w-]+)\s*:\s*(#[0-9a-f]{3,8})\s*;/gi;

function fullHex(hex: string): string {
  const h = hex.toLowerCase();
  return h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join("")}` : h;
}

const tokens = new Map<string, string>();
for (const { css } of styles)
  for (const [, name, hex] of css.matchAll(TOKEN))
    if (!tokens.has(fullHex(hex!))) tokens.set(fullHex(hex!), name!);

const colors: Use[] = styles.flatMap(({ file, css }) =>
  [...css.replace(TOKEN, "").matchAll(/#[0-9a-f]{3,8}\b/gi)].map(([hex]) => ({
    value: fullHex(hex),
    file,
  })),
);

/** All fixed lengths of the given properties, in px (1rem = 16 px). */
function lengths(property: string): { value: number; file: string }[] {
  const declaration = new RegExp(
    `(?<![\\w-])(?:${property})\\s*:\\s*([^;{}]+)`,
    "g",
  );
  return styles.flatMap(({ file, css }) =>
    [...css.matchAll(declaration)]
      .filter(([, value]) => !/clamp\(|calc\(|max\(|min\(/.test(value!))
      .flatMap(([, value]) =>
        [...value!.matchAll(/-?\d*\.?\d+(px|rem)\b/g)].map(([text, unit]) => ({
          value: Math.abs(parseFloat(text)) * (unit === "rem" ? 16 : 1),
          file,
        })),
      ),
  );
}

function rgb(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function nearestColor(hex: string): string {
  const distance = (other: string) =>
    Math.hypot(...rgb(hex).map((c, i) => c - rgb(other)[i]!));
  const [best] = [...tokens.keys(), ...EXTRA_COLORS].sort(
    (a, b) => distance(a) - distance(b),
  );
  const token = tokens.get(best!);
  return token ? `var(${token}) ${best}` : best!;
}

function nearest(value: number, allowed: number[]): number {
  return [...allowed].sort(
    (a, b) => Math.abs(a - value) - Math.abs(b - value),
  )[0]!;
}

function checkLengths(property: string, allowed: number[], extra: number[]) {
  const used = lengths(property);
  const known = new Set([...allowed, ...extra]);
  const outliers = used
    .filter(({ value }) => !known.has(value))
    .map(
      ({ value, file }) =>
        `${file}: ${value}px, use ${nearest(value, allowed)}px`,
    );
  expect(outliers).toEqual([]);
  const unused = extra.filter((e) => !used.some(({ value }) => value === e));
  expect(unused, "no longer used, remove from the EXTRA list").toEqual([]);
}

describe("design consistency", () => {
  it("finds the styles of the app", () => {
    expect(styles.length).toBeGreaterThan(30);
    expect(tokens.get("#6b4c9a")).toBe("--violet");
    expect(colors.length).toBeGreaterThan(50);
  });

  it("colours are tokens or known extras", () => {
    const known = new Set([...tokens.keys(), ...EXTRA_COLORS]);
    const outliers = colors
      .filter(({ value }) => !known.has(value))
      .map(
        ({ value, file }) =>
          `${file}: ${value}, nearest is ${nearestColor(value)}`,
      );
    expect(outliers).toEqual([]);
    const unused = EXTRA_COLORS.filter(
      (extra) => !colors.some(({ value }) => value === extra),
    );
    expect(unused, "no longer used, remove from EXTRA_COLORS").toEqual([]);
  });

  it("spacings use the common steps", () => {
    checkLengths(
      "(?:margin|padding)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|(?:row-|column-)?gap",
      SPACING,
      EXTRA_SPACING,
    );
  });

  it("corner radii use the common steps", () => {
    checkLengths("border-radius", RADII, EXTRA_RADII);
  });

  it("fixed font sizes use the common steps", () => {
    checkLengths("font-size", FONT_SIZES, EXTRA_FONT_SIZES);
  });
});
