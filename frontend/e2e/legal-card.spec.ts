import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { chooseLanguage, register, uniqueEmail } from "./helpers";
import { cards, hero, PAGES, sections } from "./legal-helpers";

// Properties of the old single legal card (calm opaque surface, rounding, padding, reading
// width, no horizontal scrolling, axe) now hold for every card of the redesign (mockup 175):
// the glance card and one card per section, instead of one shared .surface.

for (const { path } of PAGES) {
  test(`${path}: every card is calm, opaque and rounded`, async ({ page }) => {
    await page.goto(path);
    await expect(hero(page)).toHaveCount(1);
    const n = await cards(page).count();
    expect(n).toBeGreaterThanOrEqual(path === "/privacy" ? 6 : 4);
    for (let i = 0; i < n; i++) {
      const style = await cards(page)
        .nth(i)
        .evaluate((el) => {
          const s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          const tile = el.querySelector(".legal-icon")!.getBoundingClientRect();
          return {
            bg: s.backgroundColor,
            image: s.backgroundImage,
            radius: parseFloat(s.borderTopLeftRadius),
            border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`,
            shadow: s.boxShadow,
            innerLeft: tile.left - r.left,
            innerTop: tile.top - r.top,
            width: r.width,
          };
        });
      expect(style.bg, `card ${i}`).toBe("rgb(255, 255, 255)");
      expect(style.image).toBe("none");
      expect(style.radius).toBe(16);
      expect(style.border).toBe("1px solid rgb(227, 217, 238)");
      expect(style.shadow).toContain("rgba(107, 76, 154, 0.14)");
      expect(style.shadow).toContain("0px 2px 10px");
      expect(style.innerLeft).toBeGreaterThanOrEqual(16);
      expect(style.innerLeft).toBeLessThanOrEqual(20);
      expect(style.innerTop).toBeGreaterThanOrEqual(8);
      expect(style.width).toBeLessThanOrEqual(760);
    }
  });

  test(`${path}: reading width is limited to about 75 characters`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(path);
    await expect(sections(page).first()).toBeVisible();
    const ok = await page.locator(".legal-body").evaluateAll((bodies) =>
      bodies.every((el) => {
        const probe = document.createElement("div");
        probe.style.width = "75ch";
        probe.style.visibility = "hidden";
        el.appendChild(probe);
        const max = probe.getBoundingClientRect().width;
        probe.remove();
        const text = el.querySelector("p, li") ?? el;
        return text.getBoundingClientRect().width <= max + 1;
      }),
    );
    expect(ok).toBe(true);
  });

  test(`${path}: cards fill a centred column of at most 760 px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(path);
    await expect(hero(page)).toBeVisible();
    const boxes = await cards(page).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, width: r.width };
      }),
    );
    for (const b of boxes) {
      expect(b.width).toBeLessThanOrEqual(760);
      expect(b.width).toBeCloseTo(boxes[0].width, 0);
      expect(b.left).toBeCloseTo(boxes[0].left, 0);
      expect(b.left * 2 + b.width).toBeCloseTo(1280, -1);
    }
    expect(boxes[0].width).toBeGreaterThan(700);
  });

  for (const width of [320, 360, 390, 1280]) {
    test(`${path}: no horizontal scrolling at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      await expect(hero(page)).toHaveCount(1);
      await expect(sections(page).first()).toBeVisible();
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  for (const lang of ["de", "en"] as const) {
    for (const width of [360, 1280]) {
      test(`${path}: axe finds no violations in ${lang} at ${width} px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(path);
        if (lang === "en") await chooseLanguage(page, "English");
        await expect(hero(page)).toHaveCount(1);
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa"])
          .analyze();
        expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
      });
    }
  }

  test(`${path}: page is there when signed in`, async ({ page }) => {
    await register(page, uniqueEmail());
    await page.goto(path);
    await expect(hero(page)).toHaveCount(1);
    expect(await cards(page).count()).toBeGreaterThanOrEqual(4);
  });
}
