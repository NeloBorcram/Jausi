import { expect, test } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

test("create, view, edit and delete a recipe (US-04, US-05, US-06, US-19)", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes");
  await expect(page.getByText("Noch keine Rezepte")).toBeVisible();

  await page.getByRole("link", { name: "Rezept anlegen" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Tomatenreis");
  await addIngredient(page, "Reis");
  await addIngredient(page, "Tomate");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Reis kochen.\nTomaten dazugeben.");
  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(
    page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
  ).toBeVisible();
  // The ingredient list directly follows its heading; the matching section has its own list.
  const ingredients = page
    .getByRole("heading", { name: "Zutaten", exact: true })
    .locator("xpath=following-sibling::ul[1]");
  await expect(
    ingredients.getByRole("listitem").filter({ hasText: "Reis" }),
  ).toBeVisible();
  await expect(
    ingredients.getByRole("listitem").filter({ hasText: "Tomate" }),
  ).toBeVisible();
  const instructions = page.locator(".recipe-instructions");
  await expect(instructions).toHaveText("Reis kochen.\nTomaten dazugeben.");
  // The line break is rendered, not collapsed (US-05 AK 2).
  await expect(instructions).toHaveCSS("white-space", "pre-wrap");

  await page.getByRole("link", { name: "‹ Rezepte" }).click();
  await expect(page.getByRole("link", { name: "Tomatenreis" })).toBeVisible();

  await page.getByRole("link", { name: "Tomatenreis" }).click();
  await page.getByRole("link", { name: "Bearbeiten" }).click();
  await page
    .getByLabel("Name", { exact: true })
    .fill("Tomatenreis mit Kräutern");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis mit Kräutern", level: 1 }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Löschen" }).click();
  await expect(page.getByText("Rezept wirklich löschen?")).toBeVisible();
  await page.getByRole("button", { name: "Ja, löschen" }).click();

  await expect(page).toHaveURL(/\/recipes$/);
  await expect(page.getByText("Noch keine Rezepte")).toBeVisible();
});
