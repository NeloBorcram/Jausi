import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import HeroCard from "./HeroCard.vue";

// One hero component with exactly one h1; pages fill the slots.

type Props = {
  tone: "violet" | "green";
  variant: "list" | "detail" | "profile" | "profile-lg" | "text";
};

function render(props: Props, slots: string[] = ["title"]): Promise<string> {
  const content: Record<string, () => string> = {};
  for (const s of slots) content[s] = () => `slot-${s}`;
  return renderToString(
    createSSRApp({ render: () => h(HeroCard, props, content) }),
  );
}

describe("HeroCard markup", () => {
  it("renders exactly one h1 with the title slot", async () => {
    const html = await render({ tone: "violet", variant: "list" });
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>\s*slot-title\s*<\/h1>/);
  });

  it.each(["subtitle", "chip", "medallion", "actions", "corner"])(
    "renders the %s slot",
    async (slot) => {
      const html = await render({ tone: "green", variant: "detail" }, [
        "title",
        slot,
      ]);
      expect(html).toContain(`slot-${slot}`);
    },
  );
});

describe("HeroCard medallion and corner", () => {
  it("renders no medallion unless the slot is given (detail)", async () => {
    const html = await render({ tone: "violet", variant: "detail" });
    expect(html).not.toContain("hero-card__medallion");
    expect(html).not.toContain("hero-card--has-medallion");
  });
  it("marks the medallion and the corner", async () => {
    const html = await render({ tone: "violet", variant: "text" }, [
      "title",
      "medallion",
      "corner",
    ]);
    expect(html).toContain("hero-card--has-medallion");
    expect(html).toContain("hero-card__corner");
  });
});
