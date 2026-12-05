import { expect, test, type Page } from "@playwright/test";
import { addIngredient, offlineBadge, register, uniqueEmail } from "./helpers";

// US-30: where an action disappears while offline, a short sentence in its place says why.

const BLOCKED = "Ohne Verbindung nicht möglich.";

const hint = (page: Page) =>
  page.getByRole("main").getByText(BLOCKED, { exact: true });
const create = (page: Page) =>
  page.getByRole("link", { name: "Rezept anlegen" });
const edit = (page: Page) => page.getByRole("link", { name: "Bearbeiten" });
const remove = (page: Page) =>
  page.getByRole("button", { name: "Löschen", exact: true });

async function savedRecipe(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
  await addIngredient(page, "Reis");
  await page.getByLabel("Zubereitung").fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(remove(page)).toBeVisible();
}

async function top(page: Page, target: ReturnType<typeof hint>) {
  return (await target.boundingBox())!.y;
}

test("archive: the sentence takes the place of 'Rezept anlegen' until back online", async ({
  page,
  context,
}) => {
  await savedRecipe(page);
  await page.goto("/recipes");
  const recipe = page.getByRole("link", { name: "Reisgericht" });
  await expect(recipe).toBeVisible();
  await expect(create(page)).toBeVisible();
  await expect(hint(page)).toHaveCount(0);

  await context.setOffline(true);

  await expect(offlineBadge(page)).toBeVisible();
  await expect(create(page)).toHaveCount(0);
  await expect(hint(page)).toBeVisible();
  // At the place of the action: below the heading, above the recipes.
  const heading = page.getByRole("heading", { level: 1 });
  expect(await top(page, hint(page))).toBeGreaterThan(await top(page, heading));
  expect(await top(page, hint(page))).toBeLessThan(await top(page, recipe));

  await context.setOffline(false);

  await expect(create(page)).toBeVisible();
  await expect(hint(page)).toHaveCount(0);
});

test("recipe: the sentence takes the place of 'Bearbeiten' and 'Löschen' until back online", async ({
  page,
  context,
}) => {
  await savedRecipe(page);
  await expect(hint(page)).toHaveCount(0);

  await context.setOffline(true);

  await expect(offlineBadge(page)).toBeVisible();
  await expect(edit(page)).toHaveCount(0);
  await expect(remove(page)).toHaveCount(0);
  await expect(hint(page)).toBeVisible();
  // At the place of the actions: below the instructions.
  const instructions = page.getByText("Kochen.", { exact: true });
  expect(await top(page, hint(page))).toBeGreaterThan(
    await top(page, instructions),
  );

  await context.setOffline(false);

  await expect(edit(page)).toBeVisible();
  await expect(remove(page)).toBeVisible();
  await expect(hint(page)).toHaveCount(0);
});

test("recipe: an open delete question that goes away offline leaves the sentence", async ({
  page,
  context,
}) => {
  await savedRecipe(page);
  await remove(page).click();
  const question = page.getByRole("alertdialog");
  await expect(question).toBeVisible();

  await context.setOffline(true);

  await expect(question).toHaveCount(0);
  await expect(hint(page)).toBeVisible();
});
