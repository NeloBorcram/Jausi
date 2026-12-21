import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import ActionBar from "../components/ActionBar.vue";
import de from "../i18n/locales/de.json";
import en from "../i18n/locales/en.json";
import archiveSfc from "./recipes/ArchivePage.vue?raw";
import pantrySfc from "./pantry/PantryPage.vue?raw";

// Vorrat and recipe archive in the brand design: shared building blocks, no own copies.

describe("pantry page", () => {
  it("uses the green hero card with Broc and the action bar", () => {
    expect(pantrySfc).toMatch(/<HeroCard[^>]*tone="green"/);
    expect(pantrySfc).toContain("broc.webp");
    expect(pantrySfc).toContain("<ActionBar");
  });
  it("has no basket tile per row (only the remove button)", () => {
    expect(pantrySfc).not.toContain("basket");
    expect(pantrySfc).toContain("TrashIcon");
  });
});

describe("archive page", () => {
  it("uses the violet hero card with the carrot and the action bar", () => {
    expect(archiveSfc).toMatch(/<HeroCard[^>]*tone="violet"/);
    expect(archiveSfc).toContain("moehrchen.webp");
    expect(archiveSfc).toContain('variant="recipes"');
  });
  it("uses the shared filter pills and never scrolls them sideways", () => {
    expect(archiveSfc).toContain("filter-pills");
    expect(archiveSfc).not.toMatch(/overflow-x:\s*(auto|scroll)/);
  });
  it("shows the search texts as a polite status and a state card", () => {
    expect(archiveSfc).toContain("<StateCard");
    expect(archiveSfc).toContain('role="status"');
  });
});

describe("texts", () => {
  const get = (o: unknown, path: string) =>
    path
      .split(".")
      .reduce<unknown>(
        (x, k) => (x as Record<string, unknown> | undefined)?.[k],
        o,
      );
  it.each([
    "pantry.subtitle",
    "pantry.addButton",
    "recipes.archive.subtitle",
    "recipes.archive.count",
    "recipes.archive.searchPlaceholder",
    "recipes.archive.createShort",
    "recipes.archive.clearSearch",
    "recipes.archive.results",
    "recipes.archive.noMatchTitle",
    "recipes.archive.noMatchFor",
    "recipes.archive.resetSearch",
    "recipes.archive.filterAllName",
    "recipes.archive.filterFullName",
  ])("%s exists in German and English", (key) => {
    expect(get(de, key)).toBeTruthy();
    expect(get(en, key)).toBeTruthy();
  });
  it("uses the decided German wording", () => {
    expect(get(de, "pantry.subtitle")).toBe("Das hast du zu Hause.");
    expect(get(de, "recipes.archive.subtitle")).toBe("Was kochen wir heute?");
    expect(get(de, "recipes.archive.clearSearch")).toBe("Suche löschen");
    expect(get(de, "recipes.archive.noMatchFor")).toContain(
      "gibt es kein Rezept",
    );
  });
});

describe("ActionBar extras", () => {
  const render = (props: Record<string, unknown>, slots = {}) =>
    renderToString(
      createSSRApp({
        render: () =>
          h(
            ActionBar as never,
            {
              placeholder: "p",
              actionLabel: "act",
              variant: "recipes",
              ...props,
            },
            slots,
          ),
      }),
    );
  it("offers a clear button only while the field has text", async () => {
    expect(
      await render({ modelValue: "", clearLabel: "Suche löschen" }),
    ).not.toContain("Suche löschen");
    expect(
      await render({ modelValue: "apfel", clearLabel: "Suche löschen" }),
    ).toContain('aria-label="Suche löschen"');
  });
  it("lets a page bring its own field", async () => {
    const html = await render(
      { modelValue: "" },
      { field: () => h("span", "own-field") },
    );
    expect(html).toContain("own-field");
    expect(html).not.toContain('type="search"');
  });
});
