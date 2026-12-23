import { expect, test } from "@playwright/test";
import {
  addIngredient,
  register,
  uniqueEmail,
  headerBack,
  openEditPage,
} from "./helpers";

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
  // The ingredients are the list inside the "Zutaten" card.
  const ingredients = page
    .getByRole("region", { name: "Zutaten" })
    .locator("ul.ingredients");
  await expect(
    ingredients.getByRole("listitem").filter({ hasText: "Reis" }),
  ).toBeVisible();
  await expect(
    ingredients.getByRole("listitem").filter({ hasText: "Tomate" }),
  ).toBeVisible();
  // Each line of the instructions is its own numbered step (US-05 AK 2, issue #241).
  await expect(page.locator("ol.steps > li")).toHaveText([
    /Reis kochen\./,
    /Tomaten dazugeben\./,
  ]);

  await headerBack(page, "Rezepte").click();
  await expect(page.getByRole("link", { name: "Tomatenreis" })).toBeVisible();

  await page.getByRole("link", { name: "Tomatenreis" }).click();
  // The full form is not linked any more, but still answers at its address. Its own code is
  // loading, saving and the way back; the fields are those of the create form.
  await openEditPage(page);
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await expect(page).toHaveURL(/\/recipes\/\d+$/);
  await openEditPage(page);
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
