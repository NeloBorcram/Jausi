import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";

// #172 part 4: the header in style B. Two-coloured word mark and a back button
// on sub pages. Header rules: text >= 14 px, AA contrast, targets >= 44 x 44,
// no wrap or overflow at 320 px.

const BACK = { de: /^Zurück/, en: /^Back/ };
const VIOLET = "rgb(107, 76, 154)"; // --violet #6b4c9a
const VIOLET_DARK = "rgb(74, 50, 112)"; // --violet-dark #4a3270
const GREEN = "rgb(63, 107, 18)"; // --green-text #3f6b12

function header(page: Page): Locator {
  return page.getByRole("banner");
}

function backButton(page: Page, lang: "de" | "en" = "de"): Locator {
  return header(page)
    .getByRole("link", { name: BACK[lang] })
    .or(header(page).getByRole("button", { name: BACK[lang] }));
}

/** Creates a recipe and returns its detail path. */
async function createRecipe(page: Page): Promise<string> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Kopfzeilenreis");
  await addIngredient(page, "Reis");
  await page.getByLabel("Zubereitung").fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Kopfzeilenreis", level: 1 }),
  ).toBeVisible();
  return new URL(page.url()).pathname;
}

/** Contrast ratio between two rgb() strings (WCAG 2.x). */
function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = c
      .match(/\d+(\.\d+)?/g)!
      .slice(0, 3)
      .map(Number)
      .map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** The visible word mark: the element whose text is "Jausi" inside the brand link. */
async function wordMark(page: Page) {
  return header(page).evaluate((h) => {
    const brand = h.querySelector("a.brand, .brand") ?? h;
    const parts: { text: string; color: string; size: number }[] = [];
    const walker = document.createTreeWalker(brand, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const text = node.textContent!.trim();
      if (!text) continue;
      const el = node.parentElement!;
      if (el.offsetParent === null) continue;
      const s = getComputedStyle(el);
      parts.push({ text, color: s.color, size: parseFloat(s.fontSize) });
    }
    let bg = "rgba(0, 0, 0, 0)";
    for (let e: Element | null = brand; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") {
        bg = c;
        break;
      }
    }
    return { parts, bg };
  });
}

test.describe("word mark", () => {
  test("'Jau' is violet, 'si' is green #3f6b12, AA on the header background", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/login");
    const { parts, bg } = await wordMark(page);
    const jau = parts.find((p) => p.text === "Jau");
    const si = parts.find((p) => p.text === "si");
    expect(
      parts.map((p) => p.text),
      "word mark split into Jau + si",
    ).toEqual(expect.arrayContaining(["Jau", "si"]));
    expect([VIOLET, VIOLET_DARK], "colour of 'Jau'").toContain(jau!.color);
    expect(si!.color, "colour of 'si'").toBe(GREEN);
    for (const p of [jau!, si!]) {
      expect(p.size, `font size of '${p.text}'`).toBeGreaterThanOrEqual(14);
      expect(
        contrast(p.color, bg),
        `contrast of '${p.text}'`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("screen readers still read 'Jausi' as one word", async ({ page }) => {
    await page.goto("/login");
    const brand = header(page).getByRole("link").first();
    await expect(brand).toHaveAccessibleName("Jausi");
    const snapshot = await header(page).ariaSnapshot();
    expect(snapshot).not.toMatch(/Jau\s+si/);
  });
});

test.describe("back button", () => {
  test("not on the main start pages or the form pages", async ({ page }) => {
    await page.goto("/login");
    await expect(backButton(page)).toHaveCount(0);
    await register(page, uniqueEmail());
    for (const path of ["/pantry", "/recipes"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(backButton(page), path).toHaveCount(0);
    }
  });

  test("on recipe sub pages it leads to the parent page", async ({ page }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);

    await page.goto(`${detail}/edit`);
    await backButton(page).click();
    await expect(page).toHaveURL(new RegExp(`${detail}$`));

    await backButton(page).click();
    await expect(page).toHaveURL(/\/recipes$/);

    await page.goto("/recipes/new");
    await backButton(page).click();
    await expect(page).toHaveURL(/\/recipes$/);
  });

  test("parent page also when opened directly, without history", async ({
    page,
    context,
  }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);
    const fresh = await context.newPage();
    await fresh.goto(detail);
    await backButton(fresh).click();
    await expect(fresh).toHaveURL(/\/recipes$/);
  });

  test("labelled through i18n in DE and EN", async ({ page }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);
    await page.goto(detail);
    await expect(backButton(page, "de")).toBeVisible();
    await chooseLanguage(page, "English");
    await expect(backButton(page, "en")).toBeVisible();
    await expect(backButton(page, "de")).toHaveCount(0);
  });

  test("reachable and usable by keyboard", async ({ page }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);
    await page.goto(detail);
    const back = backButton(page);
    await expect(back).toBeVisible();
    let reached = false;
    for (let i = 0; i < 15 && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = await back.evaluate((el) => el === document.activeElement);
    }
    expect(reached, "back button reached by Tab").toBe(true);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/recipes$/);
  });

  test("target >= 44 x 44, text >= 14 px with AA contrast, in the fixed header", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);
    await page.goto(detail);
    const back = backButton(page);
    const box = (await back.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    const style = await back.evaluate((el) => {
      const s = getComputedStyle(el);
      let bg = "rgb(255, 255, 255)";
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor;
        if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") {
          bg = c;
          break;
        }
      }
      return {
        color: s.color,
        size: parseFloat(s.fontSize),
        bg,
        text: (el as HTMLElement).innerText.trim(),
      };
    });
    if (style.text) expect(style.size).toBeGreaterThanOrEqual(14);
    expect(contrast(style.color, style.bg)).toBeGreaterThanOrEqual(4.5);
    // Fixed header: the button stays in place when the page scrolls.
    await page.evaluate(() => window.scrollTo(0, 400));
    const after = (await back.boundingBox())!;
    expect(after.y).toBeCloseTo(box.y, 0);
  });
});

test.describe("320 px", () => {
  for (const lang of ["de", "en"] as const) {
    test(`header on a sub page stays on one line without overflow (${lang})`, async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      const detail = await createRecipe(page);
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(detail);
      if (lang === "en") await chooseLanguage(page, "English");
      await expect(backButton(page, lang)).toBeVisible();
      const r = await header(page).evaluate((h) => {
        const kids = [...h.querySelectorAll("a, button, span, img")]
          .filter((e) => (e as HTMLElement).offsetParent !== null)
          .map((e) => e.getBoundingClientRect());
        const hr = h.getBoundingClientRect();
        return {
          overflow: h.scrollWidth > h.clientWidth,
          right: Math.max(...kids.map((k) => k.right)),
          left: Math.min(...kids.map((k) => k.left)),
          hr: { top: hr.top, bottom: hr.bottom },
          tops: kids
            .filter((k) => k.height < 60)
            .map((k) => k.top + k.height / 2),
          pageScroll: document.documentElement.scrollWidth > window.innerWidth,
        };
      });
      expect(r.overflow, "header overflow").toBe(false);
      expect(r.pageScroll, "page scroll").toBe(false);
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(320);
      // Single row: all item centres within one band.
      const spread = Math.max(...r.tops) - Math.min(...r.tops);
      expect(spread, "items on one line").toBeLessThan(24);
      // Word mark itself does not wrap.
      const mark = await wordMark(page);
      expect(mark.parts.map((p) => p.text).join("")).toContain("Jausi");
    });
  }
});
