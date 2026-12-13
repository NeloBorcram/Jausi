import { describe, expect, it } from "vitest";
import css from "./style.css?raw";
import bannerSfc from "./pwa/UpdateBanner.vue?raw";

// The app shell is pinned: header sticky at the top, sizes come from tokens in :root.
// Layout is measured in E2E (e2e/app-shell.spec.ts); here the CSS text guards the rules.

/** Body of the first top-level rule whose selector is exactly `selector` (comments may precede it). */
function ruleBody(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|[}/])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(
    source,
  );
  return match?.[1] ?? "";
}

describe("shell css", () => {
  it("makes the base .app-header rule sticky", () => {
    expect(ruleBody(css, ".app-header")).toMatch(/position:\s*sticky/);
  });

  it("does not tie the header to the offline badge or back button with :has()", () => {
    expect(css).not.toMatch(/:has\(\s*\.offline-badge/);
    expect(css).not.toMatch(/:has\(\s*\.header-back/);
  });

  it("does not use the fixed 10rem scroll padding", () => {
    expect(css).not.toContain("scroll-padding-top: 10rem");
  });

  it("defines the shell size tokens in :root", () => {
    const root = ruleBody(css, ":root");
    for (const token of [
      "--header-height",
      "--footer-height",
      "--bottom-nav-height",
    ]) {
      expect(root, token).toContain(`${token}:`);
    }
  });

  it("places the update banner with --bottom-inset instead of a 56px literal", () => {
    const bottom = /bottom:[^;]*;/.exec(bannerSfc)?.[0] ?? "";
    expect(bottom).toContain("--bottom-inset");
    expect(bannerSfc).not.toContain("56px");
  });
});
