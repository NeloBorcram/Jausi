import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { chooseLanguage, register, uniqueEmail } from "./helpers";

const PAGES = [
  { path: "/privacy", h1: { de: "Datenschutz", en: "Privacy" } },
  { path: "/imprint", h1: { de: "Impressum", en: "Imprint" } },
] as const;

/** The shared card (.surface) that holds the heading and the legal text. */
function card(page: Page): Locator {
  return page
    .locator(".surface")
    .filter({ has: page.locator("h1") })
    .filter({ has: page.locator(".legal") });
}

for (const { path } of PAGES) {
  test(`${path}: text sits in a calm opaque card`, async ({ page }) => {
    await page.goto(path);
    const c = card(page);
    await expect(c).toHaveCount(1);
    const style = await c.evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        bg: s.backgroundColor,
        image: s.backgroundImage,
        radius: parseFloat(s.borderTopLeftRadius),
        padL: parseFloat(s.paddingLeft),
        padT: parseFloat(s.paddingTop),
      };
    });
    const alpha = style.bg.startsWith("rgba")
      ? Number(style.bg.split(",")[3].replace(")", ""))
      : 1;
    expect(alpha).toBe(1);
    expect(style.image).toBe("none");
    expect(style.radius).toBeGreaterThan(0);
    expect(style.padL).toBeGreaterThanOrEqual(16);
    expect(style.padT).toBeGreaterThanOrEqual(16);
  });

  test(`${path}: reading width is limited to about 75 characters`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(path);
    const ok = await page.locator(".legal").evaluate((el) => {
      const probe = document.createElement("div");
      probe.style.width = "75ch";
      probe.style.visibility = "hidden";
      el.appendChild(probe);
      const max = probe.getBoundingClientRect().width;
      probe.remove();
      const text = el.querySelector("p, li") ?? el;
      return text.getBoundingClientRect().width <= max + 1;
    });
    expect(ok).toBe(true);
  });

  for (const width of [320, 390, 1280]) {
    test(`${path}: no horizontal scrolling at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      await expect(card(page)).toHaveCount(1);
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  for (const lang of ["de", "en"] as const) {
    test(`${path}: axe finds no violations in ${lang}`, async ({ page }) => {
      await page.goto(path);
      if (lang === "en") await chooseLanguage(page, "English");
      await expect(card(page)).toHaveCount(1);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    });
  }

  test(`${path}: card is there when signed in`, async ({ page }) => {
    await register(page, uniqueEmail());
    await page.goto(path);
    await expect(card(page)).toHaveCount(1);
  });
}
