import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Request } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  headerBack,
  register,
  uniqueEmail,
} from "./helpers";

// UX decision "Anlegen angleichen": /recipes/new looks like the recipe page: violet head card
// "Neues Rezept" (name, servings and time, both optional), cards Ingredients and Preparation
// without numbers, Save first, floating back button. Mockups 175-anlegen-{360,320,1280}.

const head = (page: Page) => page.locator("[data-testid='recipe-head']");
const servings = (page: Page) => head(page).getByLabel(/^(Portionen|Servings)/);
const minutes = (page: Page) => head(page).getByLabel(/^(Zeit|Time)/);

async function open(page: Page, width = 360) {
  await page.setViewportSize({ width, height: 800 });
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
}

function trackPosts(page: Page): Request[] {
  const posts: Request[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/api\/recipes$/.test(r.url())) posts.push(r);
  });
  return posts;
}

async function fillMinimal(page: Page, name = "Linsensuppe") {
  await page.getByLabel("Name", { exact: true }).fill(name);
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
}

test("violet head card with H1, name, servings and time inside", async ({
  page,
}) => {
  await open(page);
  await expect(head(page)).toHaveCount(1);
  await expect(
    head(page).getByRole("heading", { level: 1, name: "Neues Rezept" }),
  ).toBeVisible();
  await expect(head(page).getByLabel("Name", { exact: true })).toBeVisible();
  await expect(servings(page)).toBeVisible();
  await expect(minutes(page)).toBeVisible();
  const bg = await head(page).evaluate((el) => {
    const s = getComputedStyle(el);
    return `${s.backgroundImage} ${s.backgroundColor}`;
  });
  const [r, g, b] = (bg.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  expect(b > g && r > g, `violet: ${bg}`).toBe(true);
  for (const f of [servings(page), minutes(page)]) {
    await expect(f).toHaveAttribute("inputmode", "numeric");
    expect((await f.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }
  await expect(head(page).getByText("(optional)")).toHaveCount(2);
  const [s, m] = [
    (await servings(page).boundingBox())!,
    (await minutes(page).boundingBox())!,
  ];
  expect(Math.abs(s.y - m.y), "side by side").toBeLessThanOrEqual(2);
  expect(s.x + s.width).toBeLessThanOrEqual(m.x);
});

test("English labels", async ({ page }) => {
  await open(page);
  await chooseLanguage(page, "English");
  await expect(
    head(page).getByRole("heading", { level: 1, name: "New recipe" }),
  ).toBeVisible();
  await expect(servings(page)).toHaveAccessibleName(/^Servings/);
  await expect(minutes(page)).toHaveAccessibleName(/^Time in min/);
  await expect(page.getByRole("region", { name: "Ingredients" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Preparation" })).toBeVisible();
});

test("two cards Ingredients and Preparation with icon tile, no numbers, no Grunddaten", async ({
  page,
}) => {
  await open(page);
  const cards = page.locator("main section");
  await expect(cards).toHaveCount(2);
  for (const name of ["Zutaten", "Zubereitung"]) {
    const card = page.getByRole("region", { name, exact: true });
    await expect(card.getByRole("heading", { level: 2, name })).toBeVisible();
    await expect(card.locator("svg[aria-hidden='true']").first()).toBeVisible();
  }
  await expect(page.getByText("Grunddaten")).toHaveCount(0);
  // No number badges 1/2/3 in headings.
  for (const h of await page.getByRole("heading", { level: 2 }).all()) {
    expect(await h.textContent()).not.toMatch(/\b[123]\b/);
  }
  await expect(
    page
      .getByRole("region", { name: "Zutaten" })
      .getByText("Noch keine Zutaten ausgewählt."),
  ).toBeVisible();
  await expect(
    page.getByText("Jede Zeile wird ein nummerierter Schritt."),
  ).toBeVisible();
});

test("preparation: step numbers at the field, like when editing a recipe", async ({
  page,
}) => {
  await open(page);
  const card = page.getByRole("region", { name: "Zubereitung", exact: true });
  await card.getByRole("textbox").fill("Eins\n\nZwei");
  await expect(card.getByTestId("line-numbers")).toHaveText(/^\s*1\s*2\s*$/);
});

test("existing accessible names stay", async ({ page }) => {
  await open(page);
  await expect(page.getByLabel("Name", { exact: true })).toHaveAttribute(
    "id",
    "recipe-name",
  );
  await expect(
    page.getByRole("textbox", { name: "Zubereitung", exact: true }),
  ).toHaveAttribute("id", "recipe-instructions");
  await expect(page.getByRole("combobox", { name: "Zutat" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Speichern", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Abbrechen" })).toBeVisible();
});

test("save is first in DOM and reachable; below 480 px stacked full width, from 480 px side by side with save right", async ({
  page,
}) => {
  await open(page, 360);
  const save = page.getByRole("button", { name: "Speichern", exact: true });
  const cancel = page.getByRole("main").getByText("Abbrechen", { exact: true });
  const order = await save.evaluate(
    (s, c) =>
      !!(s.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING),
    await cancel.elementHandle(),
  );
  expect(order, "Save before Cancel in the DOM").toBe(true);
  await save.scrollIntoViewIfNeeded();
  const [s, c, card] = [
    (await save.boundingBox())!,
    (await cancel.boundingBox())!,
    (await page.getByRole("region", { name: "Zubereitung" }).boundingBox())!,
  ];
  expect(s.width).toBeCloseTo(card.width, 0);
  expect(c.y).toBeGreaterThan(s.y + s.height - 1);
  expect(s.height).toBeGreaterThanOrEqual(48);
  await page.setViewportSize({ width: 600, height: 800 });
  const [s2, c2] = [(await save.boundingBox())!, (await cancel.boundingBox())!];
  expect(Math.abs(s2.y - c2.y)).toBeLessThanOrEqual(2);
  expect(s2.x).toBeGreaterThan(c2.x);
});

test("cancel stays a button-looking link back to Rezepte", async ({ page }) => {
  await open(page);
  const cancel = page.getByRole("main").getByText("Abbrechen", { exact: true });
  expect((await cancel.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(
    await cancel.evaluate((el) => getComputedStyle(el).borderTopStyle),
  ).not.toBe("none");
  await cancel.click();
  await expect(page).toHaveURL(/\/recipes$/);
});

test("floating back button to Rezepte, no back chip in the header", async ({
  page,
}) => {
  for (const width of [320, 360, 1280]) {
    await open(page, width);
    const back = headerBack(page, "Rezepte");
    await expect(back).toHaveAccessibleName("Zurück zu Rezepte");
    expect(await back.evaluate((e) => getComputedStyle(e).position)).toBe(
      "fixed",
    );
    const b = (await back.boundingBox())!;
    expect(b.width).toBeCloseTo(44, 0);
    await expect(
      page.getByRole("banner").getByRole("link", { name: /Zurück/ }),
    ).toHaveCount(0);
  }
  await back(page);
});
async function back(page: Page) {
  await headerBack(page, "Rezepte").click();
  await expect(page).toHaveURL(/\/recipes$/);
}

test("servings and time are optional: empty save sends null, values are sent as numbers", async ({
  page,
}) => {
  await open(page);
  const posts = trackPosts(page);
  await fillMinimal(page, "Ohne Zahlen");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Ohne Zahlen", level: 1 }),
  ).toBeVisible();
  const first = posts[0].postDataJSON();
  expect(first.servings ?? null).toBeNull();
  expect(first.preparationMinutes ?? null).toBeNull();

  await page.goto("/recipes/new");
  await fillMinimal(page, "Mit Zahlen");
  await servings(page).fill("4");
  await minutes(page).fill("45");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Mit Zahlen", level: 1 }),
  ).toBeVisible();
  const second = posts[1].postDataJSON();
  expect(second.servings).toBe(4);
  expect(second.preparationMinutes).toBe(45);
  await expect(head(page).getByText("4 Portionen")).toBeVisible();
  await expect(head(page).getByText("45 Min.")).toBeVisible();
});

test("invalid servings/time show an error in the head card and focus the first error field", async ({
  page,
}) => {
  await open(page);
  await fillMinimal(page);
  await servings(page).fill("0");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(servings(page)).toBeFocused();
  await expect(servings(page)).toHaveAttribute("aria-invalid", "true");
  await expect(head(page).getByRole("alert")).toBeVisible();
});

test("missing name: error below the field, focus on Name", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await expect(page.locator("#recipe-name-error")).toBeVisible();
});

for (const [width, scale] of [
  [360, 1],
  [320, 1],
  [1280, 1],
  [320, 2],
] as const) {
  test(`no horizontal scroll and no overlap at ${width} px${scale === 2 ? " with 200 % text" : ""}`, async ({
    page,
  }) => {
    await open(page, width);
    if (scale === 2) {
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
    }
    await addIngredient(page, "Tomate");
    await page.getByLabel("Name", { exact: true }).fill("A".repeat(100));
    const widths = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
    }));
    expect(widths.scroll).toBeLessThanOrEqual(widths.inner);
    // Fields of the head card do not overlap and stay inside the card.
    const card = (await head(page).boundingBox())!;
    const boxes = [
      page.getByLabel("Name", { exact: true }),
      servings(page),
      minutes(page),
    ];
    const rects = [];
    for (const f of boxes) rects.push((await f.boundingBox())!);
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(card.x);
      expect(r.x + r.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
    }
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const [a, b] = [rects[i], rects[j]];
        const overlap =
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height;
        expect(overlap, `fields ${i}/${j}`).toBe(false);
      }
  });
}

test("axe 0 violations DE and EN, incl. label-content-name-mismatch", async ({
  page,
}) => {
  await open(page);
  for (const lang of ["de", "en"]) {
    if (lang === "en") await chooseLanguage(page, "English");
    const tags = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    const mismatch = await new AxeBuilder({ page })
      .withRules(["label-content-name-mismatch"])
      .analyze();
    expect(
      [...tags.violations, ...mismatch.violations].map((v) => v.id),
    ).toEqual([]);
  }
});
