import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Removing an ingredient row of the recipe form with the keyboard keeps the keyboard
// position, like removing a pantry row: next row's remove button, else the previous one,
// else the ingredient input (WCAG 2.4.3).

const NAMES = ["Ei", "Reis", "Milch"];

const remove = (page: Page, name: string) =>
  page.getByRole("button", { name: `${name} entfernen`, exact: true });
const search = (page: Page) =>
  page.getByRole("combobox", { name: "Zutat", exact: true });

async function openEditForm(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Milchreis");
  for (const name of NAMES) await addIngredient(page, name);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("link", { name: "Zutaten bearbeiten" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.locator(".recipe-ingredient-line")).toHaveCount(3);
}

/** The names in the order the rows are shown. */
async function rowNames(page: Page): Promise<string[]> {
  return page.locator(".recipe-ingredient-name").allTextContents();
}

async function removeWithEnter(page: Page, name: string): Promise<void> {
  await remove(page, name).press("Enter");
  await expect(remove(page, name)).toHaveCount(0);
}

test("the focus moves to the next row's remove button", async ({ page }) => {
  await openEditForm(page);
  const [first, second] = await rowNames(page);
  await removeWithEnter(page, first!);
  await expect(remove(page, second!)).toBeFocused();
});

test("after the last row the focus moves to the previous remove button", async ({
  page,
}) => {
  await openEditForm(page);
  const [, second, third] = await rowNames(page);
  await removeWithEnter(page, third!);
  await expect(remove(page, second!)).toBeFocused();
});

test("after the only row the focus moves to the ingredient input", async ({
  page,
}) => {
  await openEditForm(page);
  const [first, second, third] = await rowNames(page);
  await removeWithEnter(page, first!);
  await removeWithEnter(page, second!);
  await removeWithEnter(page, third!);
  await expect(search(page)).toBeFocused();
});
