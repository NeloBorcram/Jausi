import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, addIngredient, register, uniqueEmail } from "./helpers";
import en from "../src/i18n/locales/en.json" with { type: "json" };
import de from "../src/i18n/locales/de.json" with { type: "json" };

// Issue #180 part 2: catalog names and suggestions follow the chosen language.

/** Signs out by dropping the session, then signs in again with the given language. */
async function signInWithLanguage(
  page: Page,
  email: string,
  language: "Deutsch" | "English",
): Promise<void> {
  await page.context().clearCookies();
  await page.goto("/login");
  await page
    .getByRole("button", { name: language, exact: true })
    .or(page.getByRole("radio", { name: language, exact: true }))
    .click();
  const texts = language === "English" ? en : de;
  await page.getByLabel(texts.account.email).fill(email);
  await page.getByLabel(texts.account.password, { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: texts.account.login }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

function pantryList(page: Page, texts: typeof de) {
  return page
    .getByRole("group", { name: texts.pantry.list })
    .getByRole("listitem");
}

test("pantry and suggestions show catalog names in English and back in German", async ({
  page,
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await addIngredient(page, "Tomate");
  await addIngredient(page, "Reis");
  await expect(pantryList(page, de)).toHaveText([/Reis/, /Tomate/]);

  await signInWithLanguage(page, email, "English");
  await page.goto("/pantry");
  await expect(pantryList(page, en)).toHaveText([/Rice/, /Tomato/]);
  await expect(page.getByText("Tomate", { exact: true })).toHaveCount(0);

  const input = page.getByRole("combobox", { name: en.ingredients.label });
  await input.fill("tom");
  await expect(
    page.getByRole("option", { name: "Tomato", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("option", { name: "Tomate", exact: true }),
  ).toHaveCount(0);
  await input.fill("");

  await signInWithLanguage(page, email, "Deutsch");
  await page.goto("/pantry");
  await expect(pantryList(page, de)).toHaveText([/Reis/, /Tomate/]);
  const german = page.getByRole("combobox", { name: de.ingredients.label });
  await german.fill("tom");
  await expect(
    page.getByRole("option", { name: "Tomate", exact: true }),
  ).toBeVisible();
});

test("matching works with English names", async ({ page }) => {
  const email = uniqueEmail();
  await register(page, email);
  await signInWithLanguage(page, email, "English");
  await page.goto("/pantry");
  const input = page.getByRole("combobox", { name: en.ingredients.label });
  for (const name of ["Tomato", "Rice"]) {
    await input.fill(name);
    await page.getByRole("option", { name, exact: true }).first().waitFor();
    await input.press("Enter");
  }
  await expect(pantryList(page, en)).toHaveCount(2);

  await page.goto("/recipes/new");
  await page
    .getByLabel(en.recipes.form.name, { exact: true })
    .fill("Tomatenreis");
  const recipeInput = page.getByRole("combobox", {
    name: en.ingredients.label,
  });
  for (const name of ["Rice", "Tomato", "Egg"]) {
    await recipeInput.fill(name);
    await page.getByRole("option", { name, exact: true }).first().waitFor();
    await recipeInput.press("Enter");
  }
  await page.getByLabel(en.recipes.form.instructions).fill("Cook.");
  await page.getByRole("button", { name: en.recipes.form.save }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
  ).toBeVisible();
  // Pantry has Rice and Tomato: exactly Egg is missing, names shown in English.
  await expect(page.getByText("1 ingredient missing")).toBeVisible();
  const lines = page.locator("ul.ingredients > li");
  await expect(lines).toHaveCount(3);
  for (const name of ["Rice", "Tomato", "Egg"]) {
    await expect(lines.filter({ hasText: name })).toHaveCount(1);
  }
});
