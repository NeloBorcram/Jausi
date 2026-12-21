import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import ActionBar from "./ActionBar.vue";
import barSfc from "./ActionBar.vue?raw";

// Rule 5: one pill bar, 60 px. Short label "Neu" (EN "New") comes in as a prop.

function render(props: Record<string, unknown>): Promise<string> {
  return renderToString(
    createSSRApp({
      render: () =>
        h(ActionBar, {
          modelValue: "",
          placeholder: "Rezept suchen …",
          actionLabel: "Rezept anlegen",
          variant: "recipes",
          shortLabel: "Neu",
          longLabel: "Rezept anlegen",
          ...props,
        }),
    }),
  );
}

const css = barSfc.replace(/\s+/g, "").toLowerCase();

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
  it("marks the recipes variant", async () => {
    expect(await render({})).toContain("action-bar--recipes");
  });
});

describe("ActionBar css", () => {
  it("is a 60 px white pill with border and shadow", () => {
    expect(css).toMatch(/\.action-bar\{[^}]*min-height:60px/);
    expect(css).toMatch(/\.action-bar\{[^}]*border-radius:999px/);
    expect(css).toMatch(/\.action-bar\{[^}]*background:#fff/);
    expect(css).toMatch(/\.action-bar\{[^}]*border:1\.5pxsolid#7a6f82/);
    expect(css).toMatch(
      /\.action-bar\{[^}]*box-shadow:02px10pxrgba\(107,76,154,\.14\)/,
    );
    expect(css).toMatch(/\.action-bar\{[^}]*padding:6px6px6px16px/);
  });
  it("shows the focus ring around the whole bar", () => {
    expect(css).toMatch(/\.action-bar:focus-within\{[^}]*3px[^}]*#6b4c9a/);
  });
  it("has a borderless 16 px input with muted placeholder", () => {
    expect(css).toMatch(/\.action-bar__input\{[^}]*border:(none|0)/);
    expect(css).toMatch(/\.action-bar__input\{[^}]*flex:1/);
    expect(css).toMatch(/\.action-bar__input\{[^}]*font-size:16px/);
    expect(css).toMatch(/::placeholder\{[^}]*color:#6b6072/);
  });
  it("has a 48 px primary gradient button", () => {
    expect(css).toMatch(/\.action-bar__button\{[^}]*height:48px/);
    expect(css).toMatch(/\.action-bar__button\{[^}]*#6b4c9a[^}]*#4a3270/);
    expect(css).toMatch(/\.action-bar__button\{[^}]*font-weight:800/);
  });
  it("colours the icon by variant", () => {
    expect(css).toMatch(/action-bar--pantry[^{]*\{[^}]*#3f6b12/);
    expect(css).toMatch(/action-bar--recipes[^{]*\{[^}]*#6b4c9a/);
  });
  it("switches labels at 340 and 480 px", () => {
    expect(css).toContain("min-width:480px");
    expect(css).toMatch(/max-width:339px|max-width:339\.98px/);
  });
  it("sets no horizontal scrolling", () => {
    expect(css).not.toMatch(/overflow(-x)?:(auto|scroll)/);
  });
});
