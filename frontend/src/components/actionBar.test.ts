import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import ActionBar from "./ActionBar.vue";
import barSfc from "./ActionBar.vue?raw";

// One bar for search or input plus action. Short label "Neu" (EN "New") comes in as a prop.

function render(
  props: Record<string, unknown>,
  slots: Record<string, () => unknown> = {},
): Promise<string> {
  return renderToString(
    createSSRApp({
      render: () =>
        h(
          ActionBar,
          {
            modelValue: "",
            placeholder: "Rezept suchen …",
            actionLabel: "Rezept anlegen",
            variant: "recipes",
            shortLabel: "Neu",
            longLabel: "Rezept anlegen",
            ...props,
          },
          slots,
        ),
    }),
  );
}

describe("ActionBar markup", () => {
  it("renders the search value and placeholder in a borderless input", async () => {
    const html = await render({ modelValue: "Nudeln" });
    expect(html).toMatch(/<input[^>]*value="Nudeln"/);
    expect(html).toMatch(/<input[^>]*placeholder="Rezept suchen …"/);
  });
  it("renders the search icon", async () => {
    const html = await render({});
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toMatch(/<svg[^>]*width="22"/);
  });
  it("names the action button for assistive tech", async () => {
    const html = await render({});
    // The visible short text "Neu" must be part of the name (axe label-content-name-mismatch).
    expect(html).toMatch(/<button[^>]*aria-label="Neu, Rezept anlegen"/);
  });
  it("recipes: short and long label, short is Neu", async () => {
    const html = await render({});
    expect(html).toMatch(/action-bar__label--short[^>]*>\s*Neu\s*</);
    expect(html).toMatch(/action-bar__label--long[^>]*>\s*Rezept anlegen\s*</);
  });
  it("pantry: round plus button without a text label", async () => {
    const html = await render({
      variant: "pantry",
      actionLabel: "Zutat hinzufügen",
      placeholder: "Zutat hinzufügen …",
    });
    expect(html).toMatch(/<button[^>]*aria-label="Zutat hinzufügen"/);
    expect(html).not.toContain("action-bar__label");
    expect(html).toContain("action-bar--pantry");
  });

  it("offers a clear button only while the field has text", async () => {
    expect(
      await render({ modelValue: "", clearLabel: "Suche löschen" }),
    ).not.toContain("Suche löschen");
    expect(
      await render({ modelValue: "apfel", clearLabel: "Suche löschen" }),
    ).toContain('aria-label="Suche löschen"');
  });

  it("lets a page bring its own field", async () => {
    const html = await render({}, { field: () => h("span", "own-field") });
    expect(html).toContain("own-field");
    expect(html).not.toContain('type="search"');
  });
});

// The input itself has no outline, so without this rule the keyboard focus would be invisible
// (WCAG 2.4.7). Only the CSS text can be checked here; there is no E2E test for it yet.
it("shows the focus ring around the whole bar", () => {
  const css = barSfc.replace(/\s+/g, "");
  expect(css).toMatch(/\.action-bar:focus-within\{[^}]*outline:[23]pxsolid/);
});
