import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { i18n } from "../i18n";
import IngredientInput from "./IngredientInput.vue";

// US-13: the ingredient field as a combobox, before anything was typed.

function render(count = 1, placeholder?: string): Promise<string> {
  const app = createSSRApp({
    render: () =>
      Array.from({ length: count }, () => h(IngredientInput, { placeholder })),
  }).use(i18n);
  return renderToString(app);
}

function attributes(html: string, tag: string, name: string): string[] {
  const found = html.matchAll(
    new RegExp(`<${tag}[^>]*\\s${name}="([^"]*)"`, "g"),
  );
  return Array.from(found, (match) => match[1]!);
}

describe("ingredient field before typing", () => {
  it("is a labelled combobox with a closed suggestion list", async () => {
    const html = await render();

    expect(attributes(html, "input", "role")).toEqual(["combobox"]);
    expect(attributes(html, "input", "aria-expanded")).toEqual(["false"]);
    expect(attributes(html, "label", "for")).toEqual(
      attributes(html, "input", "id"),
    );
    expect(html).not.toContain('role="listbox"');
    // Nothing is referenced that does not exist yet.
    expect(html).not.toContain("aria-controls");
    expect(html).not.toContain("aria-activedescendant");
  });

  it("shows no error and announces nothing", async () => {
    const html = await render();

    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain("aria-invalid");
    const status = html.match(/<p role="status"[^>]*>([\s\S]*?)<\/p>/)?.[1];
    expect(status?.replace(/<!--[\s\S]*?-->/g, "").trim()).toBe("");
  });

  it("shows the placeholder of the page using it", async () => {
    const html = await render(1, "+ Zutat suchen …");

    expect(attributes(html, "input", "placeholder")).toEqual([
      "+ Zutat suchen …",
    ]);
  });

  it("keeps two fields on one page apart", async () => {
    const ids = attributes(await render(2), "input", "id");

    expect(new Set(ids).size).toBe(2);
  });
});
