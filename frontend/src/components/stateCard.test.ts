import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import StateCard from "./StateCard.vue";

function render(props: Record<string, unknown>, withActions = true) {
  return renderToString(
    createSSRApp({
      render: () =>
        h(
          StateCard,
          {
            figure: "/mascot/carrot.svg",
            title: "Noch keine Rezepte",
            ...props,
          },
          withActions ? { actions: () => h("button", "Rezept anlegen") } : {},
        ),
    }),
  );
}

describe("StateCard", () => {
  it("renders figure at 96 px, title and text", async () => {
    const html = await render({ text: "Lege dein erstes Rezept an." });
    expect(html).toMatch(/<img[^>]*src="\/mascot\/carrot\.svg"/);
    expect(html).toMatch(/<img[^>]*width="96"/);
    expect(html).toMatch(/<img[^>]*alt=""/);
    expect(html).toContain("Noch keine Rezepte");
    expect(html).toContain("Lege dein erstes Rezept an.");
  });
  it("carries the state-card class and renders the actions slot", async () => {
    const html = await render({});
    expect(html).toContain("state-card");
    expect(html).toContain("<button>Rezept anlegen</button>");
  });
  it("is a live status only when info", async () => {
    expect(await render({ info: true })).toContain('role="status"');
    expect(await render({})).not.toContain('role="status"');
  });
  it("does not add a heading level", async () => {
    expect(await render({})).not.toMatch(/<h[1-6]\b/);
  });
});
