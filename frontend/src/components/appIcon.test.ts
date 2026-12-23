import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import AppIcon from "./AppIcon.vue";
import type { IconName } from "./AppIcon.vue";
import TrashIcon from "./TrashIcon.vue";

// Icon set: own 24x24 SVGs, 2 px stroke, round caps, currentColor, decorative.

const NAMES: IconName[] = [
  "basket",
  "book",
  "user",
  "smile",
  "shield",
  "file-text",
  "log-out",
  "trash",
  "pencil",
  "plus",
  "search",
  "chevron-left",
  "chevron-right",
  "check",
  "globe",
];

function render(props: {
  name: string;
  size?: number;
  strokeWidth?: number;
}): Promise<string> {
  return renderToString(
    createSSRApp({
      render: () =>
        h(
          AppIcon,
          props as { name: IconName; size?: number; strokeWidth?: number },
        ),
    }),
  );
}

function shapes(html: string): string[] {
  return html.match(/<(path|line|circle|rect|polyline|ellipse)\b[^>]*>/g) ?? [];
}

function geometry(html: string): string {
  return shapes(html).join("");
}

describe("svg of every icon", () => {
  it("is a 24x24 outline in the text colour, decorative and not focusable", async () => {
    const html = await render({ name: "plus" });
    expect(html).toMatch(/^<svg\b/);
    for (const attribute of [
      'viewBox="0 0 24 24"',
      'fill="none"',
      'stroke="currentColor"',
      'stroke-width="2"',
      'stroke-linecap="round"',
      'stroke-linejoin="round"',
      'aria-hidden="true"',
      'focusable="false"',
    ]) {
      expect(html).toContain(attribute);
    }
  });
});

describe("size", () => {
  it("defaults to 24 px", async () => {
    const html = await render({ name: "plus" });
    expect(html).toContain('width="24"');
    expect(html).toContain('height="24"');
  });

  it("sets width and height from the size prop", async () => {
    const html = await render({ name: "plus", size: 20 });
    expect(html).toContain('width="20"');
    expect(html).toContain('height="20"');
  });
});

describe("strokeWidth", () => {
  it.each([3, 2.6])("sets stroke-width %s from the prop", async (w) => {
    const html = await render({ name: "check", strokeWidth: w });
    expect(html).toContain(`stroke-width="${w}"`);
    expect(html).not.toContain('stroke-width="2"');
  });
});

describe("distinct drawings", () => {
  it("gives every name its own geometry", async () => {
    const seen = new Map<string, IconName>();
    for (const name of NAMES) {
      const g = geometry(await render({ name }));
      expect(g, `${name} has no geometry`).not.toBe("");
      expect(seen.get(g), `${name} equals ${seen.get(g)}`).toBeUndefined();
      seen.set(g, name);
    }
    expect(seen.size).toBe(NAMES.length);
  });
});

describe("unknown name", () => {
  it("renders nothing and does not throw", async () => {
    const html = await render({ name: "does-not-exist" });
    expect(html).not.toContain("<svg");
  });
});

describe("TrashIcon", () => {
  it("keeps its class and size and draws the trash icon of AppIcon", async () => {
    const html = await renderToString(
      createSSRApp({ render: () => h(TrashIcon) }),
    );
    expect(html).toContain("trash-icon");
    expect(html).toContain('aria-hidden="true"');
    const trash = await render({ name: "trash" });
    expect(geometry(trash)).not.toBe("");
    expect(geometry(html)).toBe(geometry(trash));
  });
});
