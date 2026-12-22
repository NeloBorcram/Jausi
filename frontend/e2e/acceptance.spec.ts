import { expect, test } from "@playwright/test";
import {
  addIngredient,
  login,
  PASSWORD,
  register,
  uniqueEmail,
  pantryTick,
} from "./helpers";

test("US-02 AK 2: empty pantry shows a hint and the add control is reachable", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await expect(page.getByText("Noch keine Zutaten im Vorrat")).toBeVisible();
  await expect(
    page.getByText("Füge oben deine erste Zutat hinzu."),
  ).toBeVisible();
  const input = page.getByRole("combobox", { name: "Zutat" });
  await expect(input).toBeVisible();
  await input.focus();
  await expect(input).toBeFocused();
});

test("US-03 AK 2: removing a pantry item needs no confirmation", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await pantryTick(page, "Reis").click();
  await expect(pantryTick(page, "Reis")).not.toBeChecked();
  await page.getByRole("button", { name: "Reis entfernen" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByText("Noch keine Zutaten im Vorrat")).toBeVisible();
});

test("US-05 AK 3: empty archive shows a hint and a link to create a recipe", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes");
  await expect(page.getByText("Noch keine Rezepte")).toBeVisible();
  await page.getByRole("link", { name: "Rezept anlegen" }).click();
  await expect(page).toHaveURL(/\/recipes\/new$/);
});

test("US-19 AK 1: deleting asks for confirmation and cancel keeps the recipe", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Reispfanne");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Braten.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Reispfanne", level: 1 }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Löschen" }).click();
  await expect(page.getByRole("alertdialog")).toContainText(
    "Rezept wirklich löschen?",
  );
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await page.goto("/recipes");
  await expect(page.getByRole("link", { name: "Reispfanne" })).toBeVisible();
});

test("US-24 AK 1: a second browser context sees the same recipe and pantry item", async ({
  page,
  browser,
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await addIngredient(page, "Tomate");
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Tomatensalat");
  await addIngredient(page, "Tomate");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Schneiden.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatensalat", level: 1 }),
  ).toBeVisible();

  const other = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    viewport: { width: 360, height: 740 },
  });
  const second = await other.newPage();
  await login(second, email, PASSWORD);
  await expect(second.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  await expect(
    second.getByRole("listitem").filter({ hasText: "Tomate" }),
  ).toBeVisible();
  await second.goto("/recipes");
  await expect(
    second.getByRole("link", { name: "Tomatensalat" }),
  ).toBeVisible();
  await other.close();
});
