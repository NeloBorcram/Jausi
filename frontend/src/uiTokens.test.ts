import { describe, expect, it } from "vitest";
import css from "./style.css?raw";

// Design basis: shared tokens in :root. Existing tokens (--space-1..4, --radius,
// --radius-card, --shadow-card) keep their meaning; the new ones use distinct names.

function rootBlock(source: string): string {
  return /:root\s*\{([\s\S]*?)\n\}/.exec(source)?.[1] ?? "";
}

function token(name: string): string {
  const match = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(rootBlock(css));
  return (match?.[1] ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

const COLORS: Record<string, string> = {
  "--color-violet": "#6b4c9a",
  "--color-violet-dark": "#4a3270",
  "--color-violet-light": "#7d5aae",
  "--color-violet-deep": "#4a3470",
  "--color-green": "#3f6b12",
  "--color-green-light": "#88c13f",
  "--color-green-dark": "#2f5a0c",
  "--color-green-mid": "#5a8a22",
  "--color-orange": "#8a3f0c",
  "--color-orange-bg": "#ffe4d0",
  "--color-orange-tile": "#fff0e4",
  "--color-yellow": "#ffd95a",
  "--color-red": "#b42318",
  "--color-red-bg": "#fdecea",
  "--color-card-border": "#e3d9ee",
  "--color-page": "#faf7ef",
};

describe("design tokens", () => {
  it.each(Object.entries(COLORS))("defines %s as %s", (name, value) => {
    expect(token(name)).toBe(value);
  });

  it.each([
    ["--radius-sm", "12px"],
    ["--radius-md", "16px"],
    ["--radius-lg", "20px"],
    ["--space-4px", "4px"],
    ["--space-8px", "8px"],
    ["--space-12px", "12px"],
    ["--space-16px", "16px"],
    ["--space-24px", "24px"],
  ])("defines %s as %s", (name, value) => {
    expect(token(name)).toBe(value);
  });

  it("defines the card shadow", () => {
    expect(token("--shadow-ui-card")).toBe("0 2px 10px rgba(107,76,154,.14)");
  });

  it("defines the hero shadow", () => {
    expect(token("--shadow-hero")).toBe("0 8px 24px rgba(74,52,112,.25)");
  });

  it("keeps the existing tokens", () => {
    expect(token("--radius-card")).toBe("14px");
    expect(token("--space-1")).toBe("0.25rem");
  });
});
