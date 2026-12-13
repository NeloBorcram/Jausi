import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  login,
  offlineBadge,
  offlinePopover,
  PASSWORD,
  register,
  uniqueEmail,
} from "./helpers";

async function createRecipe(
  page: Page,
  name: string,
  ingredients: string[],
): Promise<void> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  for (const ingredient of ingredients) await addIngredient(page, ingredient);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

/** Waits until the service worker controls the page, reloading once if needed. */
async function waitForServiceWorker(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (await page.evaluate(() => navigator.serviceWorker.controller === null)) {
    await page.reload();
  }
  await expect
    .poll(() =>
      page.evaluate(() => navigator.serviceWorker.controller !== null),
    )
    .toBe(true);
}

/** Registers, fills pantry (Reis, Tomate) and archive (Tomatenreis, Eierreis) and warms the copy. */
async function prepareOnline(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await addIngredient(page, "Tomate");
  await expect(
    page
      .getByRole("group", { name: "Zutaten im Vorrat" })
      .getByRole("listitem"),
  ).toHaveCount(2);
  await createRecipe(page, "Tomatenreis", ["Reis", "Tomate"]);
  await createRecipe(page, "Eierreis", ["Reis", "Ei"]);
  await page.goto("/recipes");
  await expect(page.getByRole("link", { name: "Eierreis" })).toBeVisible();
  await page.getByRole("link", { name: "Tomatenreis" }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
  ).toBeVisible();
  await page.goto("/pantry");
  await expect(page.getByText("Reis", { exact: true })).toBeVisible();
  await waitForServiceWorker(page);
}

test("US-30 AK 1: pantry, archive and recipe detail are readable offline after a reload", async ({
  page,
  context,
}) => {
  await prepareOnline(page);
  await context.setOffline(true);

  await page.reload();
  await expect(offlineBadge(page)).toBeVisible();
  const pantry = page.getByRole("group", { name: "Zutaten im Vorrat" });
  await expect(pantry.getByRole("listitem")).toHaveText([/Reis/, /Tomate/]);

  await page.goto("/recipes");
  await expect(offlineBadge(page)).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Tomatenreis" }),
  ).toContainText("alles da");
  await expect(
    page.getByRole("listitem").filter({ hasText: "Eierreis" }),
  ).toContainText("1 fehlt");

  await page.getByRole("link", { name: "Tomatenreis" }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Tomate" }),
  ).toBeVisible();
  await expect(page.getByText("Kochen.")).toBeVisible();
});

test("US-30 AK 2: changes are not possible offline", async ({
  page,
  context,
}) => {
  await prepareOnline(page);
  await context.setOffline(true);

  await page.reload();
  await expect(offlineBadge(page)).toBeVisible();
  await offlineBadge(page).click();
  await expect(
    offlinePopover(page).getByText(
      "Offline heißt: keine Verbindung zum Server. Du kannst alles lesen, aber nichts ändern.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Zutat" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Reis entfernen" }),
  ).toHaveCount(0);

  await page.goto("/recipes");
  await expect(page.getByRole("link", { name: "Rezept anlegen" })).toHaveCount(
    0,
  );

  await page.getByRole("link", { name: "Tomatenreis" }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Zutaten bearbeiten" }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Löschen" })).toHaveCount(0);
});

test("US-30 AK 3: logout deletes the local copy", async ({ page, context }) => {
  await prepareOnline(page);
  const before = await page.evaluate(() => Object.keys(localStorage));
  expect(
    before.filter((key) => key.includes("offline")).length,
  ).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Konto-Menü" }).click();
  await page.getByRole("link", { name: "Konto", exact: true }).click();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login$/);

  const after = await page.evaluate(() => Object.keys(localStorage));
  expect(after.filter((key) => key.includes("offline"))).toEqual([]);

  await context.setOffline(true);
  await page.goto("/pantry");
  await expect(page.getByText("Reis", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Tomate", { exact: true })).toHaveCount(0);
});

// Bug: after the first visit the service worker does not control the page until a reload,
// so offline the code of a not yet opened page cannot be loaded.
test("US-30 AK 1: a recipe not opened before is readable offline without a prior reload", async ({
  page,
  browser,
  baseURL,
}) => {
  // Seeded in a separate context: saving a recipe opens its detail and would load that code.
  const email = uniqueEmail();
  const seed = await browser.newContext({ baseURL });
  const seedPage = await seed.newPage();
  await register(seedPage, email);
  await addIngredient(seedPage, "Reis");
  await createRecipe(seedPage, "Reispfanne", ["Reis"]);
  await seed.close();

  // First visit of this context; from here on only in-app navigation, never a reload.
  await login(page, email, PASSWORD);
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Hauptnavigation" })
    .getByRole("link", { name: "Rezepte" })
    .click();
  const recipe = page.getByRole("link", { name: "Reispfanne" });
  await expect(recipe).toBeVisible();

  // An active worker has finished the precache; it must also take control of this page.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(() => navigator.serviceWorker.controller !== null),
    )
    .toBe(true);

  await page.context().setOffline(true);
  await recipe.click();
  await expect(
    page.getByRole("heading", { name: "Reispfanne", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText("Kochen.")).toBeVisible();
});
