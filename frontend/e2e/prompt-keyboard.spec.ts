import { expect, test, type Locator, type Page } from "@playwright/test";
import { addIngredient, PASSWORD, register, uniqueEmail } from "./helpers";

// The delete prompts close with Escape, and closing one without deleting returns the focus
// to the button that opened it.

async function openRecipe(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Reisgericht", level: 1 }),
  ).toBeVisible();
}

async function openAccount(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/account");
}

const cancel = (page: Page) =>
  page.getByRole("button", { name: "Abbrechen", exact: true });

async function openWithKeyboard(opener: Locator): Promise<void> {
  await opener.focus();
  await opener.press("Enter");
}

const closing = [
  ["Escape", (page: Page) => page.keyboard.press("Escape")],
  ["Abbrechen", (page: Page) => cancel(page).press("Enter")],
] as const;

test("delete recipe: the prompt takes the focus; Escape and 'Abbrechen' close it and focus 'Löschen' again", async ({
  page,
}) => {
  await openRecipe(page);
  const opener = page.getByRole("button", { name: "Löschen", exact: true });
  for (const [how, close] of closing) {
    await openWithKeyboard(opener);
    await expect(cancel(page), how).toBeFocused();

    await close(page);

    await expect(page.getByRole("alertdialog"), how).toHaveCount(0);
    await expect(opener, how).toBeFocused();
    await expect(
      page.getByRole("heading", { name: "Reisgericht", level: 1 }),
    ).toBeVisible();
  }
});

test("delete account: Escape and 'Abbrechen' close the password step and the last question and focus 'Konto endgültig löschen' again", async ({
  page,
}) => {
  await openAccount(page);
  await page
    .getByRole("button", { name: "Konto löschen …", exact: true })
    .click();
  const opener = page.getByRole("button", {
    name: "Konto endgültig löschen",
    exact: true,
  });
  const password = page.getByLabel("Passwort zur Bestätigung eingeben");
  for (const [how, close] of closing) {
    await openWithKeyboard(opener);
    // Escape is pressed from within the prompt, as a keyboard user would.
    await password.fill(PASSWORD);

    await close(page);

    await expect(password, `password step, ${how}`).toHaveCount(0);
    await expect(opener, `password step, ${how}`).toBeFocused();

    await openWithKeyboard(opener);
    await password.fill(PASSWORD);
    await page.getByRole("button", { name: "Weiter" }).press("Enter");
    // The last question takes the focus.
    await expect(cancel(page), how).toBeFocused();

    await close(page);

    await expect(page.getByRole("dialog"), how).toHaveCount(0);
    await expect(password, `last question, ${how}`).toHaveCount(0);
    await expect(opener, `last question, ${how}`).toBeFocused();
  }
});
