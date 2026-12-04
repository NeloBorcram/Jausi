import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail, offlineBadge } from "./helpers";

async function createRecipe(
  page: Page,
  name: string,
  ingredients: string[],
): Promise<void> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  for (const ingredient of ingredients) await addIngredient(page, ingredient);
  await page.getByLabel("Zubereitung").fill("Kochen.");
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
    page.getByText(
      "Änderungen sind möglich, sobald die Verbindung wieder besteht.",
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
  await expect(page.getByRole("link", { name: "Bearbeiten" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Löschen" })).toHaveCount(0);
});

test("US-30 AK 3: logout deletes the local copy", async ({ page, context }) => {
  await prepareOnline(page);
  const before = await page.evaluate(() => Object.keys(localStorage));
  expect(
    before.filter((key) => key.includes("offline")).length,
  ).toBeGreaterThan(0);

  await page.getByRole("link", { name: "Konto" }).click();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login$/);

  const after = await page.evaluate(() => Object.keys(localStorage));
  expect(after.filter((key) => key.includes("offline"))).toEqual([]);

  await context.setOffline(true);
  await page.goto("/pantry");
  await expect(page.getByText("Reis", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Tomate", { exact: true })).toHaveCount(0);
});
