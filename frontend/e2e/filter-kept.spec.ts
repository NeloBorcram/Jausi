import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  register,
  uniqueEmail,
  headerBack,
  pantryTick,
} from "./helpers";

// US-08, issue #99: the archive filter is still set after looking at a recipe.

async function createRecipe(
  page: Page,
  name: string,
  ingredient: string,
): Promise<void> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await addIngredient(page, ingredient);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

/** Archive with the filter on, then into the only fully matching recipe. */
async function openRecipeFromFilteredArchive(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(pantryTick(page, "Reis")).toBeVisible();
  await createRecipe(page, "Milchreis", "Reis");
  await createRecipe(page, "Eierspeise", "Ei");

  await page.goto("/recipes");
  await page.getByRole("button", { name: "Alles da 1" }).click();
  await page.getByRole("link", { name: "Milchreis", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Milchreis", level: 1 }),
  ).toBeVisible();
}

async function expectFilteredArchive(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/recipes(\?[^/]*)?$/);
  await expect(
    page.getByRole("link", { name: "Milchreis", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Alles da 1" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Alle 2" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.getByRole("link", { name: "Eierspeise" })).toHaveCount(0);
}

test("the filter is kept when returning through the back link and with the browser's back button", async ({
  page,
}) => {
  await openRecipeFromFilteredArchive(page);
  await headerBack(page, "Rezepte").click();
  await expectFilteredArchive(page);

  await page.getByRole("link", { name: "Milchreis", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Milchreis", level: 1 }),
  ).toBeVisible();
  await page.goBack();
  await expectFilteredArchive(page);
});
