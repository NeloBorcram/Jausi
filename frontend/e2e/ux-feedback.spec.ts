import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  openAccountPage,
  PASSWORD,
  register,
  uniqueEmail,
} from "./helpers";

// Issue #100: feedback and focus around logout and deleting (US-19, US-24, US-26).

async function openAccount(page: Page): Promise<void> {
  await openAccountPage(page);
  await expect(page).toHaveURL(/\/account$/);
}

/** A new account on the detail page of its only recipe. */
async function openRecipe(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Omelett");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await addIngredient(page, "Ei");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Omelett", level: 1 }),
  ).toBeVisible();
}

/** Opens the last step of the account deletion with the keyboard. */
async function openAccountDeletePrompt(page: Page): Promise<Locator> {
  await register(page, uniqueEmail());
  await openAccount(page);
  await page
    .getByRole("button", { name: "Konto löschen …", exact: true })
    .press("Enter");
  await page
    .getByRole("button", { name: "Konto endgültig löschen", exact: true })
    .press("Enter");
  await page.getByLabel("Passwort zur Bestätigung eingeben").fill(PASSWORD);
  await page.getByRole("button", { name: "Weiter" }).press("Enter");
  // The last step of the account deletion is a plain dialog since #173.
  const prompt = page.getByRole("dialog");
  await expect(prompt).toBeVisible();
  return prompt;
}

async function expectFocusInside(prompt: Locator): Promise<void> {
  await expect
    .poll(
      () =>
        prompt.evaluate((element) => element.contains(document.activeElement)),
      { message: "focus is inside the prompt" },
    )
    .toBe(true);
}

test("back after logout shows the login, not an empty account page", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await openAccount(page);
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goBack();

  await expect(page).toHaveURL(/\/login(\?.*)?$/);
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abmelden" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Konto löschen" })).toHaveCount(
    0,
  );
});

test("deleting a recipe is confirmed with a status message", async ({
  page,
}) => {
  await openRecipe(page);
  await page.getByRole("button", { name: "Löschen", exact: true }).click();
  await page.getByRole("button", { name: "Ja, löschen" }).click();
  await expect(page).toHaveURL(/\/recipes$/);
  await expect(
    page.getByRole("status").filter({ hasText: /gelöscht/i }),
  ).toBeVisible();
});

test("deleting the account is confirmed with a status message", async ({
  page,
}) => {
  const prompt = await openAccountDeletePrompt(page);
  await prompt
    .getByRole("button", { name: "Ja, Konto endgültig löschen" })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("status").filter({ hasText: /Konto.*gelöscht/i }),
  ).toBeVisible();
});

test("the recipe delete prompt takes the focus", async ({ page }) => {
  await openRecipe(page);
  await page
    .getByRole("button", { name: "Löschen", exact: true })
    .press("Enter");
  const prompt = page.getByRole("alertdialog");
  await expect(prompt).toBeVisible();
  await expectFocusInside(prompt);
});

test("the account delete prompt takes the focus", async ({ page }) => {
  await expectFocusInside(await openAccountDeletePrompt(page));
});

test("'Ja, löschen' and 'Abbrechen' are at least 8px apart at 360px", async ({
  page,
}) => {
  await openRecipe(page);
  await page.getByRole("button", { name: "Löschen", exact: true }).click();
  const prompt = page.getByRole("alertdialog");
  const yes = (await prompt
    .getByRole("button", { name: "Ja, löschen" })
    .boundingBox())!;
  const no = (await prompt
    .getByRole("button", { name: "Abbrechen" })
    .boundingBox())!;
  // Side by side or wrapped onto two lines: the larger distance is the visible gap.
  const gap = Math.max(
    no.x - (yes.x + yes.width),
    yes.x - (no.x + no.width),
    no.y - (yes.y + yes.height),
    yes.y - (no.y + no.height),
  );
  expect(gap).toBeGreaterThanOrEqual(8);
});
