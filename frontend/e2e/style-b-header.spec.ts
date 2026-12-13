import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  HEADER_BACK_LABEL,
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
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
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
    for (const path of ["/pantry", "/recipes", "/account"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(header(page).getByText("‹"), path).toHaveCount(0);
    }
    // Signed in, the legal pages have no footer; the way back is "‹ Konto".
    for (const path of ["/privacy", "/imprint"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(header(page).getByText("‹"), path).toHaveCount(1);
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
      await expect(back, c.path).toHaveAccessibleName(
        HEADER_BACK_LABEL[c.name],
      );
      // Label in name: the visible word is part of the accessible name.
      expect(HEADER_BACK_LABEL[c.name], c.path).toContain(c.name);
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
    await expect(headerBack(page, BACK.list.en)).toHaveAccessibleName(
      "Back to Recipes",
    );
    await page.goto(`${detail}/edit`);
    await expect(headerBack(page, BACK.recipe.en)).toHaveText("‹ Recipe");
    await expect(headerBack(page, BACK.recipe.en)).toHaveAccessibleName(
      "Back to recipe",
    );
    await expect(header(page).getByText(/Rezept/)).toHaveCount(0);
  });

  test("main navigation link 'Rezepte' keeps its name next to the back button", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);
    await page.goto(detail);
    await expect(headerBack(page, "Rezepte")).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: /Haupt/ })
        .getByRole("link", { name: "Rezepte", exact: true }),
    ).toHaveCount(1);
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
});

// Layout rules (UX 11.12.): below 480 px the back button takes the place of the logo and
// the logo icon is hidden; from 480 px the back button stands left of the logo. Everywhere:
// one line, no horizontal scroll, and nothing in the header moves on the same page while
// loading or when switching between online and offline.

const WIDTHS = [320, 360, 390, 480, 768, 1280];
type Lang = "de" | "en";
type Box = { x: number; y: number; width: number; height: number } | null;

/** The offline badge in the header, in the current language. */
function badge(page: Page, lang: Lang): Locator {
  return header(page).getByRole("button", {
    name:
      lang === "de"
        ? "Offline – nur lesen. Erklärung anzeigen"
        : "Offline – read only. Show explanation",
  });
}

function logoIcon(page: Page): Locator {
  return header(page).locator(".brand img");
}

function langButton(page: Page, lang: Lang): Locator {
  return header(page).getByRole("button", {
    name: lang === "de" ? /^DE/ : /^EN/,
  });
}

function avatar(page: Page, lang: Lang): Locator {
  return header(page)
    .getByRole("link", { name: lang === "de" ? "Konto" : "Account" })
    .or(
      header(page).getByRole("button", {
        name: lang === "de" ? "Konto-Menü" : "Account menu",
      }),
    );
}

async function boxOf(l: Locator): Promise<Box> {
  if (!(await l.first().isVisible())) return null;
  const b = (await l.first().boundingBox())!;
  return {
    x: Math.round(b.x),
    y: Math.round(b.y),
    width: Math.round(b.width),
    height: Math.round(b.height),
  };
}

/** Positions of logo, back button, language button and avatar. */
async function headerPositions(page: Page, lang: Lang, back?: Locator) {
  return {
    logo: await boxOf(logoIcon(page)),
    back: back ? await boxOf(back) : null,
    lang: await boxOf(langButton(page, lang)),
    avatar: await boxOf(avatar(page, lang)),
  };
}

async function expectOneLineNoScroll(page: Page, what: string) {
  const r = await header(page).evaluate((h) => {
    const items = [...h.querySelectorAll("a, button, img")]
      .filter((e) => {
        const s = getComputedStyle(e);
        const b = e.getBoundingClientRect();
        // Skip the bottom bar navigation and screen-reader-only items.
        return (
          b.width > 2 &&
          b.height > 2 &&
          s.visibility !== "hidden" &&
          !e.closest(".main-nav--bar")
        );
      })
      .map((e) => e.getBoundingClientRect());
    return {
      header: h.scrollWidth > h.clientWidth,
      page: document.documentElement.scrollWidth > window.innerWidth,
      left: Math.min(...items.map((b) => b.left)),
      right: Math.max(...items.map((b) => b.right)),
      centres: items.map((b) => b.top + b.height / 2),
      width: window.innerWidth,
    };
  });
  expect(r.page, `${what}: page scroll`).toBe(false);
  expect(r.header, `${what}: header overflow`).toBe(false);
  expect(r.left, `${what}: left edge`).toBeGreaterThanOrEqual(0);
  expect(r.right, `${what}: right edge`).toBeLessThanOrEqual(r.width);
  expect(
    Math.max(...r.centres) - Math.min(...r.centres),
    `${what}: one line`,
  ).toBeLessThan(12);
}

test.describe("back button placement", () => {
  for (const lang of ["de", "en"] as const) {
    test(`below 480 px in place of the logo, from 480 px left of the logo (${lang})`, async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      const detail = await createRecipe(page);
      if (lang === "en") await chooseLanguage(page, "English");
      const word = lang === "de" ? "Rezepte" : "Recipes";
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 720 });
        await page.goto("/recipes");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const logoMain = (await boxOf(logoIcon(page)))!;
        await page.goto(detail);
        const back = headerBack(page, word);
        await expect(back, `${width}`).toBeVisible();
        const b = (await boxOf(back))!;
        expect(b.width, `${width}: width`).toBeGreaterThanOrEqual(44);
        expect(b.height, `${width}: height`).toBeGreaterThanOrEqual(44);
        if (width < 480) {
          await expect(
            logoIcon(page),
            `${width}: logo icon hidden`,
          ).toBeHidden();
          // At the logo's place: starts where the logo starts on a main page.
          expect(
            Math.abs(b.x - logoMain.x),
            `${width}: at the logo's place`,
          ).toBeLessThanOrEqual(8);
        } else {
          const logo = await boxOf(logoIcon(page));
          expect(logo, `${width}: logo visible`).not.toBeNull();
          expect(
            b.x + b.width,
            `${width}: left of the logo`,
          ).toBeLessThanOrEqual(logo!.x);
        }
        await expectOneLineNoScroll(page, `${lang} ${width}`);
      }
    });
  }

  test("text >= 14 px with AA contrast, header fixed when scrolling", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const detail = await createRecipe(page);
    await page.goto(detail);
    const back = headerBack(page, BACK.list.de);
    const box = (await back.boundingBox())!;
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
    expect((await back.boundingBox())!.y, "fixed header").toBeCloseTo(box.y, 0);
  });
});

test.describe("header is still: loading and online/offline", () => {
  for (const lang of ["de", "en"] as const) {
    test(`signed in, recipe pages, all widths (${lang})`, async ({
      page,
      context,
    }) => {
      test.setTimeout(180_000);
      await register(page, uniqueEmail());
      const detail = await createRecipe(page);
      if (lang === "en") await chooseLanguage(page, "English");
      const pages = [
        { path: detail, word: lang === "de" ? "Rezepte" : "Recipes" },
        { path: "/recipes/new", word: lang === "de" ? "Rezepte" : "Recipes" },
        { path: `${detail}/edit`, word: lang === "de" ? "Rezept" : "Recipe" },
        { path: "/recipes", word: null },
        { path: "/pantry", word: null },
      ] as const;
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 720 });
        for (const p of pages) {
          await context.setOffline(false);
          await page.goto(p.path);
          const back = p.word ? headerBack(page, p.word) : undefined;
          // Right after the first paint vs. after loading has settled.
          await expect(langButton(page, lang)).toBeVisible();
          const early = await headerPositions(page, lang, back);
          await page.waitForLoadState("networkidle");
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          const online = await headerPositions(page, lang, back);
          const what = `${lang} ${width} ${p.path}`;
          expect(online, `${what}: loading`).toEqual(early);
          await expectOneLineNoScroll(page, `${what} online`);
          await context.setOffline(true);
          await expect(badge(page, lang)).toBeVisible();
          expect(
            await headerPositions(page, lang, back),
            `${what}: offline`,
          ).toEqual(online);
          await expectOneLineNoScroll(page, `${what} offline`);
          await context.setOffline(false);
          await expect(badge(page, lang)).toBeHidden();
          expect(
            await headerPositions(page, lang, back),
            `${what}: back online`,
          ).toEqual(online);
        }
      }
    });

    test(`signed out, all widths (${lang})`, async ({ page, context }) => {
      await page.goto("/login");
      if (lang === "en") await chooseLanguage(page, "English");
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 720 });
        for (const path of ["/login", "/register", "/privacy", "/imprint"]) {
          await context.setOffline(false);
          await page.goto(path);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(header(page).getByText("‹")).toHaveCount(0);
          const online = await headerPositions(page, lang);
          const what = `${lang} ${width} ${path}`;
          await expectOneLineNoScroll(page, `${what} online`);
          await context.setOffline(true);
          await expect(badge(page, lang)).toBeVisible();
          expect(await headerPositions(page, lang), `${what}: offline`).toEqual(
            online,
          );
          await expectOneLineNoScroll(page, `${what} offline`);
        }
      }
    });
  }
});

test.describe("fixed case: recipe pages at 320 px offline", () => {
  for (const lang of ["de", "en"] as const) {
    test(`back button at the logo's place, one line, nothing moves (${lang})`, async ({
      page,
      context,
    }) => {
      await register(page, uniqueEmail());
      const detail = await createRecipe(page);
      if (lang === "en") await chooseLanguage(page, "English");
      await page.setViewportSize({ width: 320, height: 640 });
      for (const [path, word] of [
        [detail, lang === "de" ? "Rezepte" : "Recipes"],
        ["/recipes/new", lang === "de" ? "Rezepte" : "Recipes"],
        [`${detail}/edit`, lang === "de" ? "Rezept" : "Recipe"],
      ] as const) {
        await context.setOffline(false);
        await page.goto(path);
        const back = headerBack(page, word);
        await expect(back).toBeVisible();
        const online = await headerPositions(page, lang, back);
        await context.setOffline(true);
        await expect(badge(page, lang)).toBeVisible();
        await expect(back).toHaveText(`‹ ${word}`);
        await expect(logoIcon(page)).toBeHidden();
        await expect(langButton(page, lang)).toBeVisible();
        await expect(avatar(page, lang).first()).toBeVisible();
        expect(await headerPositions(page, lang, back), path).toEqual(online);
        await expectOneLineNoScroll(page, `${lang} 320 offline ${path}`);
      }
    });
  }
});
