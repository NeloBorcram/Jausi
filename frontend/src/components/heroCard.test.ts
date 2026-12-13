import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import HeroCard from "./HeroCard.vue";
import heroSfc from "./HeroCard.vue?raw";

// Hero measurements (rule 1): one component, one h1. Layout comes from the CSS text.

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

const css = heroSfc.replace(/\s+/g, "").toLowerCase();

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

  it.each(["violet", "green"] as const)("marks tone %s", async (tone) => {
    const html = await render({ tone, variant: "list" });
    expect(html).toContain(`hero-card--${tone}`);
  });

  it.each(["list", "detail", "profile", "profile-lg", "text"] as const)(
    "marks variant %s",
    async (variant) => {
      const html = await render({ tone: "violet", variant });
      expect(html).toContain(`hero-card--${variant}`);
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

describe("HeroCard css", () => {
  it("reserves title space only beside a right medallion", () => {
    expect(css).toMatch(
      /hero-card--has-medallion[^{]*hero-card__title\{[^}]*padding-right:92px/,
    );
    expect(css).not.toMatch(/[}>]\.hero-card__title\{[^}]*padding-right/);
  });
  it("moves the medallion above the title under 340 px for every variant", () => {
    expect(css).toMatch(
      /max-width:339\.98px\)\{[^@]*hero-card__medallion\{[^}]*position:static/,
    );
  });
  it("uses the violet gradient", () => {
    expect(css).toMatch(
      /hero-card--violet\{[^}]*#4a3470[^}]*#6b4c9a[^}]*#7d5aae/,
    );
  });
  it("uses the green gradient", () => {
    expect(css).toMatch(
      /hero-card--green\{[^}]*#2f5a0c[^}]*#3f6b12[^}]*#5a8a22/,
    );
  });
  it("has radius 20, hero shadow and a 22 px dot pattern", () => {
    expect(css).toContain("border-radius:20px");
    expect(css).toContain("box-shadow:08px24pxrgba(74,52,112,.25)");
    expect(css).toMatch(/radial-gradient/);
    expect(css).toContain("22px22px");
  });
  it("sizes the medallion 72 px, profile 104 px", () => {
    expect(css).toMatch(/hero-card__medallion\{[^}]*width:72px/);
    expect(css).toMatch(
      /hero-card--profile[^{]*hero-card__medallion\{[^}]*width:104px/,
    );
  });
  it("sizes the medallion 136 px for profile-lg (avatar page)", () => {
    expect(css).toMatch(
      /hero-card--profile-lg[^{]*hero-card__medallion\{[^}]*width:136px/,
    );
  });
  it("sets no horizontal scrolling", () => {
    expect(css).not.toMatch(/overflow(-x)?:(auto|scroll)/);
  });
  it("styles title, subtitle and chip", () => {
    expect(css).toMatch(/hero-card__title\{[^}]*clamp\(22px,7vw,30px\)/);
    expect(css).toMatch(/hero-card__title\{[^}]*font-weight:800/);
    expect(css).toMatch(/hero-card__title\{[^}]*color:#fff/);
    expect(css).toMatch(/hero-card__subtitle\{[^}]*font-size:17px/);
    expect(css).toMatch(/hero-card__chip\{[^}]*background:#ffd95a/);
    expect(css).toMatch(/hero-card__chip\{[^}]*color:#4a3270/);
  });
  it("never breaks words anywhere", () => {
    expect(css).not.toContain("overflow-wrap:anywhere");
  });
});
