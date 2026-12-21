import { expect, test, type Page } from "@playwright/test";
import {
  accountMenuButton,
  addIngredient,
  offlineBadge,
  PASSWORD,
  register,
  uniqueEmail,
} from "./helpers";

// After the signed-out message on a recipe form, signing in to the same account in another
// tab and returning removes the message and shows the account again, without a save.

async function openForm(page: Page): Promise<string> {
  const email = uniqueEmail();
  await register(page, email);
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Omelett");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await addIngredient(page, "Ei");
  await page.getByLabel("Menge für Ei").fill("2");
  await page.getByLabel("Einheit für Ei").fill("Stück");
  return email;
}

/** Ends the session like an expiry: every cookie but the CSRF token goes. */
async function expireSession(page: Page): Promise<void> {
  const cookies = await page.context().cookies();
  for (const { name } of cookies.filter((c) => c.name !== "XSRF-TOKEN")) {
    await page.context().clearCookies({ name });
  }
}

const signedOutAlert = (page: Page) =>
  page.getByRole("alert").filter({ hasText: "Du wurdest abgemeldet." });

const accountLink = (page: Page) => accountMenuButton(page);

async function signInElsewhereAndReturn(
  page: Page,
  email: string,
): Promise<void> {
  const opened = page.context().waitForEvent("page");
  await signedOutAlert(page)
    .getByRole("link", { name: "Anmelden", exact: true })
    .click();
  const tab = await opened;
  await tab.getByLabel("E-Mail-Adresse").fill(email);
  await tab.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await tab.getByRole("button", { name: "Anmelden" }).click();
  await expect(tab.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  await tab.close();
  await page.bringToFront();
  // Headless browsers do not report a tab switch, so send what a real one sends.
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
}

async function expectSignedInAgain(page: Page): Promise<void> {
  await expect(signedOutAlert(page)).toHaveCount(0);
  await expect(accountLink(page)).toBeVisible();
  await expect(page).toHaveURL(/\/recipes\/new$/);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Omelett");
  await expect(
    page.getByRole("textbox", { name: "Zubereitung", exact: true }),
  ).toHaveValue("Alles in die Pfanne.");
  await expect(page.getByLabel("Menge für Ei")).toHaveValue("2");
  await expect(page.getByLabel("Einheit für Ei")).toHaveValue("Stück");
}

test("message after a save: gone after signing in elsewhere and returning", async ({
  page,
}) => {
  const email = await openForm(page);
  await expireSession(page);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(signedOutAlert(page)).toBeVisible();
  await expect(accountLink(page)).toHaveCount(0);

  await signInElsewhereAndReturn(page, email);

  await expectSignedInAgain(page);
});

test("message after a reconnect: gone after signing in elsewhere and returning", async ({
  page,
}) => {
  const email = await openForm(page);
  await page.context().setOffline(true);
  await expect(offlineBadge(page)).toBeVisible();
  await expireSession(page);
  await page.context().setOffline(false);
  await expect(signedOutAlert(page)).toBeVisible();
  await expect(accountLink(page)).toHaveCount(0);

  await signInElsewhereAndReturn(page, email);

  await expectSignedInAgain(page);
});
