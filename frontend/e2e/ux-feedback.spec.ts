import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  openAccountPage,
  register,
  uniqueEmail,
} from "./helpers";

// Issue #100: feedback around logout and deleting a recipe (US-19, US-24). The focus in the
// delete prompts is in prompt-keyboard.spec.ts, deleting the account in account.spec.ts.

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
  // The two answers are at least 8 px apart, so the wrong one is not tapped by accident.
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

  await prompt.getByRole("button", { name: "Ja, löschen" }).click();
  await expect(page).toHaveURL(/\/recipes$/);
  await expect(
    page.getByRole("status").filter({ hasText: /gelöscht/i }),
  ).toBeVisible();
});
