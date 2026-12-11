import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  headerBack,
  register,
  uniqueEmail,
} from "./helpers";

// #172 part 4: the header in style B. Two-coloured word mark and a back button
// on sub pages. Header rules: text >= 14 px, AA contrast, targets >= 44 x 44,
// no wrap or overflow at 320 px.

const VIOLET = "rgb(107, 76, 154)"; // --violet #6b4c9a
const GREEN = "rgb(63, 107, 18)"; // --green-text #3f6b12

function header(page: Page): Locator {
  return page.getByRole("banner");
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

const BACK = {
  list: { de: "Rezepte", en: "Recipes" }, // detail and new -> /recipes
  recipe: { de: "Rezept", en: "Recipe" }, // edit -> detail
} as const;

/** Every link or button in the whole page that looks like a back link. */
function anyBackLike(page: Page): Locator {
  return page
    .getByRole("link")
    .filter({ hasText: /‹|Zurück|Back/ })
    .or(page.getByRole("button").filter({ hasText: /‹|Zurück|Back/ }));
}

async function logoBox(page: Page) {
  return (await header(page)
    .locator(".brand img, a.brand")
    .first()
    .boundingBox())!;
}

test.describe("word mark (from 400 px, #199)", () => {
  for (const width of [400, 1280]) {
    test(`'Jau' #6b4c9a, 'si' #3f6b12, both AA, at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 720 });
      await page.goto("/login");
      const { parts, bg } = await wordMark(page);
      expect(
        parts.map((p) => p.text),
        "word mark split into Jau + si",
      ).toEqual(expect.arrayContaining(["Jau", "si"]));
      const jau = parts.find((p) => p.text === "Jau")!;
      const si = parts.find((p) => p.text === "si")!;
      expect(jau.color, "colour of 'Jau'").toBe(VIOLET);
      expect(si.color, "colour of 'si'").toBe(GREEN);
      for (const p of [jau, si]) {
        expect(p.size, `font size of '${p.text}'`).toBeGreaterThanOrEqual(14);
        expect(
          contrast(p.color, bg),
          `contrast of '${p.text}'`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  test("screen readers still read 'Jausi' as one word", async ({ page }) => {
    await page.goto("/login");
    const brand = header(page).getByRole("link").first();
    await expect(brand).toHaveAccessibleName("Jausi");
    const snapshot = await header(page).ariaSnapshot();
    expect(snapshot).not.toMatch(/Jau\s+si/);
  });
});

test.describe("back button", () => {
  test("not on main pages, account, legal or form pages", async ({ page }) => {
    for (const path of ["/login", "/register", "/privacy", "/imprint"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(header(page).getByText("‹"), path).toHaveCount(0);
    }
    await register(page, uniqueEmail());
    for (const path of [
      "/pantry",
      "/recipes",
      "/account",
      "/privacy",
      "/imprint",
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(header(page).getByText("‹"), path).toHaveCount(0);
    }
  });

  test("texts, accessible names and targets on detail, new and edit", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);
    const cases = [
      { path: detail, name: BACK.list.de, target: /\/recipes$/ },
      { path: "/recipes/new", name: BACK.list.de, target: /\/recipes$/ },
      {
        path: `${detail}/edit`,
        name: BACK.recipe.de,
        target: new RegExp(`${detail}$`),
      },
    ];
    for (const c of cases) {
      await page.goto(c.path);
      const back = headerBack(page, c.name);
      await expect(back, c.path).toHaveText(`‹ ${c.name}`);
      await expect(back, c.path).toHaveAccessibleName(c.name);
      await expect(
        back.locator('[aria-hidden="true"]').filter({ hasText: "‹" }),
        `${c.path}: arrow aria-hidden`,
      ).toHaveCount(1);
      // Exactly one back link on the page: the one in the header.
      await expect(
        anyBackLike(page),
        `${c.path}: only one back link`,
      ).toHaveCount(1);
      await expect(page.getByRole("main").getByText("‹"), c.path).toHaveCount(
        0,
      );
      await back.click();
      await expect(page, c.path).toHaveURL(c.target);
    }
  });

  test("parent page also when opened directly, without history", async ({
    page,
    context,
  }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);
    const fresh = await context.newPage();
    await fresh.goto(`${detail}/edit`);
    await headerBack(fresh, BACK.recipe.de).click();
    await expect(fresh).toHaveURL(new RegExp(`${detail}$`));
    await headerBack(fresh, BACK.list.de).click();
    await expect(fresh).toHaveURL(/\/recipes$/);
  });

  test("labelled through i18n in EN", async ({ page }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);
    await page.goto(detail);
    await chooseLanguage(page, "English");
    await expect(headerBack(page, BACK.list.en)).toHaveText("‹ Recipes");
    await page.goto(`${detail}/edit`);
    await expect(headerBack(page, BACK.recipe.en)).toHaveText("‹ Recipe");
    await expect(header(page).getByText(/Rezept/)).toHaveCount(0);
  });

  test("reachable and usable by keyboard", async ({ page }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);
    await page.goto(detail);
    const back = headerBack(page, BACK.list.de);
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

  for (const width of [320, 1280]) {
    test(`left of the logo, logo does not move, fixed, 44 x 44, AA at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 720 });
      await register(page, uniqueEmail());
      const detail = await createRecipe(page);
      await page.goto("/recipes");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const logoMain = await logoBox(page);
      await page.goto(detail);
      const back = headerBack(page, BACK.list.de);
      const box = (await back.boundingBox())!;
      const logo = await logoBox(page);
      expect(logo.x, "logo x unchanged").toBeCloseTo(logoMain.x, 0);
      expect(logo.y, "logo y unchanged").toBeCloseTo(logoMain.y, 0);
      expect(
        box.x + box.width,
        "back button left of the logo",
      ).toBeLessThanOrEqual(logo.x);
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
        return { color: s.color, size: parseFloat(s.fontSize), bg };
      });
      expect(style.size).toBeGreaterThanOrEqual(14);
      expect(contrast(style.color, style.bg)).toBeGreaterThanOrEqual(4.5);
      await page.evaluate(() => window.scrollTo(0, 400));
      const after = (await back.boundingBox())!;
      expect(after.y, "fixed header").toBeCloseTo(box.y, 0);
    });
  }
});

test.describe("320 px", () => {
  for (const lang of ["de", "en"] as const) {
    test(`back, logo, language and avatar fit on one line (${lang})`, async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      const detail = await createRecipe(page);
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(detail);
      if (lang === "en") await chooseLanguage(page, "English");
      const items = [
        headerBack(page, BACK.list[lang]),
        header(page).locator(".brand img, a.brand").first(),
        header(page).getByRole("button", {
          name: lang === "de" ? /^DE/ : /^EN/,
        }),
        header(page)
          .getByRole("link", { name: lang === "de" ? "Konto" : "Account" })
          .or(
            header(page).getByRole("button", {
              name: lang === "de" ? "Konto-Menü" : "Account menu",
            }),
          ),
      ];
      const boxes = [];
      for (const it of items) {
        await expect(it.first()).toBeVisible();
        boxes.push((await it.first().boundingBox())!);
      }
      for (const b of boxes) {
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(320);
      }
      const centres = boxes.map((b) => b.y + b.height / 2);
      expect(
        Math.max(...centres) - Math.min(...centres),
        "one line",
      ).toBeLessThan(12);
      const scroll = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth > window.innerWidth,
        header: (() => {
          const h = document.querySelector("header")!;
          return h.scrollWidth > h.clientWidth;
        })(),
      }));
      expect(scroll.page, "page scroll").toBe(false);
      expect(scroll.header, "header overflow").toBe(false);
    });
  }
});
