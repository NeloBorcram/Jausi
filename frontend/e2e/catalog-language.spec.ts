import { expect, test, type Page } from "@playwright/test";
import {
  PASSWORD,
  addIngredient,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";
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
  await chooseLanguage(page, language);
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
