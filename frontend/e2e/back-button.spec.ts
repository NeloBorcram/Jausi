import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  headerBack,
  register,
  uniqueEmail,
} from "./helpers";

// Floating round back button (decision 13.12., mockup 175-rezeptseite-icons): sub pages have
// no back chip in the header; a 44 px round button floats below the header at the top left.
// Phones reserve 52 px at the top of sub pages. The header itself, with the logo at the same
// place on every page: header-language-button.spec.ts.

const PHONES = [360, 320] as const;

async function createRecipe(page: Page): Promise<string> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Knopfreis");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Knopfreis", level: 1 }),
  ).toBeVisible();
  return new URL(page.url()).pathname;
}

test("no back chip in the header; main pages and signed-out pages have no back button", async ({
  page,
}) => {
  const anyBack = page.getByRole("link", { name: /Zurück zu|Back to/ });
  for (const path of ["/login", "/register", "/privacy", "/imprint"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(anyBack, `${path} signed out`).toHaveCount(0);
  }
  await register(page, uniqueEmail());
  const detail = await createRecipe(page);
  for (const path of [detail, "/privacy", "/imprint", "/account/avatar"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const header = page.getByRole("banner");
    await expect(header.getByText("‹"), path).toHaveCount(0);
    await expect(
      header.getByRole("link", { name: /Zurück/ }),
      path,
    ).toHaveCount(0);
    await expect(header.locator(".header-back"), path).toHaveCount(0);
  }
  for (const path of ["/pantry", "/recipes", "/account"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(anyBack, path).toHaveCount(0);
  }
});

test("round 44 px button at top left below the header, name names the target", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await register(page, uniqueEmail());
  const detail = await createRecipe(page);
  const cases = [
    { path: detail, name: "Rezepte" as const },
    { path: "/privacy", name: "Konto" as const },
    { path: "/imprint", name: "Konto" as const },
    { path: "/account/avatar", name: "Konto" as const },
  ];
  for (const width of [...PHONES, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const c of cases) {
      await page.goto(c.path);
      const back = headerBack(page, c.name);
      await expect(back, `${width} ${c.path}`).toBeVisible();
      const b = (await back.boundingBox())!;
      const hb = (await page.getByRole("banner").boundingBox())!;
      expect(b.width, `${width} ${c.path}: width`).toBeCloseTo(44, 0);
      expect(b.height, `${width} ${c.path}: height`).toBeCloseTo(44, 0);
      expect(b.y, `${width} ${c.path}: below header`).toBeGreaterThanOrEqual(
        hb.y + hb.height - 0.5,
      );
      const radius = await back.evaluate((el) =>
        parseFloat(getComputedStyle(el).borderTopLeftRadius),
      );
      expect(radius, `${width} ${c.path}: round`).toBeGreaterThanOrEqual(22);
      const pos = await back.evaluate((el) => getComputedStyle(el).position);
      expect(pos).toBe("fixed");
      if (width < 960) {
        expect(b.x, `${width} ${c.path}: left`).toBeCloseTo(12, 0);
        expect(b.y, `${width} ${c.path}: top`).toBeCloseTo(72, 0);
      } else {
        expect(b.x, `${c.path}: beside the column`).toBeCloseTo(
          width / 2 - 440 - 56,
          0,
        );
      }
      await expect(
        back.locator("svg[aria-hidden='true']"),
        `${c.path}: icon hidden from AT`,
      ).toHaveCount(1);
      await expect(back).toHaveText("");
    }
  }
});

test("one back button per sub page, named after its target and leading there also without history, in German and English", async ({
  page,
  context,
}) => {
  await register(page, uniqueEmail());
  const detail = await createRecipe(page);
  const cases = [
    { path: detail, de: "Rezepte", en: "Recipes", target: /\/recipes$/ },
    {
      path: "/recipes/new",
      de: "Rezepte",
      en: "Recipes",
      target: /\/recipes$/,
    },
    {
      path: `${detail}/edit`,
      de: "Rezept",
      en: "Recipe",
      target: new RegExp(`${detail}$`),
    },
    { path: "/privacy", de: "Konto", en: "Account", target: /\/account$/ },
    { path: "/imprint", de: "Konto", en: "Account", target: /\/account$/ },
    {
      path: "/account/avatar",
      de: "Konto",
      en: "Account",
      target: /\/account$/,
    },
  ] as const;
  for (const c of cases) {
    // A new tab: opened directly, there is no history to go back to.
    const tab = await context.newPage();
    await tab.goto(c.path);
    await expect(headerBack(tab, c.de), c.path).toBeVisible();
    await expect(
      tab
        .getByRole("link", { name: /Zurück/ })
        .or(tab.getByRole("button", { name: /Zurück/ })),
      `${c.path}: only one`,
    ).toHaveCount(1);
    await headerBack(tab, c.de).click();
    await expect(tab, c.path).toHaveURL(c.target);
    await tab.close();
  }
  await chooseLanguage(page, "English");
  for (const c of cases) {
    await page.goto(c.path);
    await expect(headerBack(page, c.en), c.path).toBeVisible();
  }
});

test("phone sub page reserves 52 px below the header; button stays when scrolling", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  const detail = await createRecipe(page);
  await page.setViewportSize({ width: 360, height: 640 });
  for (const path of [detail, "/privacy", "/account/avatar"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const gap = await page.evaluate(() => {
      const h = document.querySelector("header")!.getBoundingClientRect();
      const first = document.querySelector("main")!.firstElementChild!;
      return first.getBoundingClientRect().top - h.bottom;
    });
    expect(gap, `${path}: reserved space`).toBeGreaterThanOrEqual(51.5);
    const back = headerBack(page, path === detail ? "Rezepte" : "Konto");
    const before = (await back.boundingBox())!;
    await page.evaluate(() => {
      document.body.style.minHeight = "3000px";
      window.scrollTo(0, 600);
    });
    // The button fades out and slides 8 px while scrolling down (150 ms); measure at rest.
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollBy(0, -20));
    await page.waitForTimeout(400);
    const after = (await back.boundingBox())!;
    expect(after.y, `${path}: stays`).toBeCloseTo(before.y, 0);
    expect(after.x).toBeCloseTo(before.x, 0);
    await expect(back).toBeInViewport();
  }
});

test("first Tab stop is the back button; Enter goes to the target", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  const detail = await createRecipe(page);
  await page.goto(detail);
  await expect(headerBack(page, "Rezepte")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(headerBack(page, "Rezepte")).toBeFocused();
  const outline = await headerBack(page, "Rezepte").evaluate((el) => {
    const s = getComputedStyle(el);
    return { w: parseFloat(s.outlineWidth), style: s.outlineStyle };
  });
  expect(outline.style).not.toBe("none");
  expect(outline.w).toBeGreaterThanOrEqual(2);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/recipes$/);
  await page.goto("/account/avatar");
  // The avatar page focuses the chosen tile on opening; from the start of the document
  // (no focus) the back button is the first stop.
  await page.evaluate(() => {
    const start = document.createElement("span");
    start.tabIndex = -1;
    document.body.prepend(start);
    start.focus();
  });
  await page.keyboard.press("Tab");
  await expect(headerBack(page, "Konto")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/account$/);
});
