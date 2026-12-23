import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Removing an ingredient with the keyboard keeps the keyboard position, like removing a pantry
// row: next row's remove button, else the previous one, else the ingredient input (WCAG 2.4.3).
// The create form and "Zutaten bearbeiten" on the recipe page each have their own code for it.

const remove = (page: Page, name: string) =>
  page.getByRole("button", { name: `${name} entfernen`, exact: true });

async function openCreateForm(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Milchreis");
  for (const name of ["Ei", "Reis", "Milch"]) await addIngredient(page, name);
}

async function openIngredientsSection(page: Page): Promise<void> {
  await openCreateForm(page);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("button", { name: "Zutaten bearbeiten" }).click();
}

async function removeWithEnter(page: Page, name: string): Promise<void> {
  await remove(page, name).press("Enter");
  await expect(remove(page, name)).toHaveCount(0);
}

for (const [where, open] of [
  ["create form", openCreateForm],
  ["recipe page", openIngredientsSection],
] as const) {
  test(`${where}: after removing a row the focus moves to the previous, the next, then the ingredient input`, async ({
    page,
  }) => {
    await open(page);
    await expect(page.locator(".recipe-ingredient-line")).toHaveCount(3);
    // In the order the rows are shown.
    const [first, second, third] = (
      await page.locator(".recipe-ingredient-name").allTextContents()
    ).map((name) => name.trim());

    // The last row: to the previous one.
    await removeWithEnter(page, third!);
    await expect(remove(page, second!)).toBeFocused();
    // The first row: to the next one.
    await removeWithEnter(page, first!);
    await expect(remove(page, second!)).toBeFocused();
    // The only row: to the search.
    await removeWithEnter(page, second!);
    await expect(
      page.getByRole("combobox", { name: "Zutat", exact: true }),
    ).toBeFocused();
  });
}
