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

/** Opens a prompt with the keyboard; returns the opener's locator. */
async function openWithKeyboard(opener: Locator): Promise<Locator> {
  await opener.focus();
  await opener.press("Enter");
  return opener;
}

const closing = [
  ["Escape", (page: Page) => page.keyboard.press("Escape")],
  ["Abbrechen", (page: Page) => cancel(page).press("Enter")],
] as const;

for (const [how, close] of closing) {
  test(`delete recipe: ${how} closes the prompt and focuses 'Löschen' again`, async ({
    page,
  }) => {
    await openRecipe(page);
    const opener = await openWithKeyboard(
      page.getByRole("button", { name: "Löschen", exact: true }),
    );
    await expect(cancel(page)).toBeFocused();

    await close(page);

    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(
      page.getByRole("heading", { name: "Reisgericht", level: 1 }),
    ).toBeVisible();
  });

  test(`delete account, password step: ${how} closes it and focuses 'Konto endgültig löschen' again`, async ({
    page,
  }) => {
    await openAccount(page);
    await page
      .getByRole("button", { name: "Konto löschen …", exact: true })
      .click();
    const opener = await openWithKeyboard(
      page.getByRole("button", {
        name: "Konto endgültig löschen",
        exact: true,
      }),
    );
    const password = page.getByLabel("Passwort zur Bestätigung eingeben");
    // Escape is pressed from within the prompt, as a keyboard user would.
    await password.fill(PASSWORD);

    await close(page);

    await expect(password).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test(`delete account, last question: ${how} closes it and focuses 'Konto endgültig löschen' again`, async ({
    page,
  }) => {
    await openAccount(page);
    await page
      .getByRole("button", { name: "Konto löschen …", exact: true })
      .click();
    const opener = await openWithKeyboard(
      page.getByRole("button", {
        name: "Konto endgültig löschen",
        exact: true,
      }),
    );
    await page.getByLabel("Passwort zur Bestätigung eingeben").fill(PASSWORD);
    await page.getByRole("button", { name: "Weiter" }).press("Enter");
    await expect(cancel(page)).toBeFocused();

    await close(page);

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByLabel("Passwort zur Bestätigung eingeben"),
    ).toHaveCount(0);
    await expect(opener).toBeFocused();
  });
}
