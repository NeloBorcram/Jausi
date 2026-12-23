import { expect, test, type Page, type Request } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";

// UX decision "Anlegen angleichen": /recipes/new looks like the recipe page: head card "Neues
// Rezept" (name, servings and time, both optional), cards Ingredients and Preparation. Here:
// the texts, the optional numbers and the head card on narrow screens; everything else of the
// form is in style-b-recipe-form.spec.ts.

const head = (page: Page) => page.locator("[data-testid='recipe-head']");
const servings = (page: Page) => head(page).getByLabel(/^(Portionen|Servings)/);
const minutes = (page: Page) => head(page).getByLabel(/^(Zeit|Time)/);

async function open(page: Page) {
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

test("head card and the two cards carry their texts in German and English", async ({
  page,
}) => {
  await open(page);
  await expect(
    head(page).getByRole("heading", { level: 1, name: "Neues Rezept" }),
  ).toBeVisible();
  await expect(head(page).getByLabel("Name", { exact: true })).toBeVisible();
  await expect(head(page).getByText("(optional)")).toHaveCount(2);
  // Number keyboard on phones.
  for (const f of [servings(page), minutes(page)])
    await expect(f).toHaveAttribute("inputmode", "numeric");
  for (const name of ["Zutaten", "Zubereitung"]) {
    const card = page.getByRole("region", { name, exact: true });
    await expect(card.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  await expect(
    page.getByRole("combobox", { name: "Zutat", exact: true }),
  ).toHaveAttribute("placeholder", "+ Zutat suchen …");
  await expect(
    page.getByText("Jede Zeile wird ein nummerierter Schritt."),
  ).toBeVisible();

  await chooseLanguage(page, "English");
  await expect(
    head(page).getByRole("heading", { level: 1, name: "New recipe" }),
  ).toBeVisible();
  await expect(servings(page)).toHaveAccessibleName(/^Servings/);
  await expect(minutes(page)).toHaveAccessibleName(/^Time in min/);
  await expect(page.getByRole("region", { name: "Ingredients" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Preparation" })).toBeVisible();
});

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

test("head card at 320, 360 and 1280 px and with 200 % text at 320 px: fields stay inside and apart, no side scroll", async ({
  page,
}) => {
  await open(page);
  await addIngredient(page, "Tomate");
  await page.getByLabel("Name", { exact: true }).fill("A".repeat(100));
  for (const [width, percent] of [
    [320, 100],
    [360, 100],
    [1280, 100],
    [320, 200],
  ] as const) {
    const what = `${width}px, ${percent} % text`;
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = `${size}%`;
    }, percent);
    const widths = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
    }));
    expect(widths.scroll, what).toBeLessThanOrEqual(widths.inner);
    const card = (await head(page).boundingBox())!;
    const rects = [];
    for (const f of [
      page.getByLabel("Name", { exact: true }),
      servings(page),
      minutes(page),
    ])
      rects.push((await f.boundingBox())!);
    for (const r of rects) {
      expect(r.x, what).toBeGreaterThanOrEqual(card.x);
      expect(r.x + r.width, what).toBeLessThanOrEqual(
        card.x + card.width + 0.5,
      );
    }
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const [a, b] = [rects[i], rects[j]];
        const overlap =
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height;
        expect(overlap, `${what}: fields ${i}/${j}`).toBe(false);
      }
  }
});
