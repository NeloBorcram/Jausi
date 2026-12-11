import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  login,
  PASSWORD,
  register,
  uniqueEmail,
} from "./helpers";

// Signing out or in in a second tab: back on the first one, the page follows, not only
// the header.

/** Headless browsers do not report a tab switch, so send what a real one sends. */
async function returnTo(page: Page): Promise<void> {
  await page.bringToFront();
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
}

async function signOutElsewhereAndReturn(page: Page): Promise<void> {
  const tab = await page.context().newPage();
  await tab.goto("/account");
  await tab.getByRole("button", { name: "Abmelden" }).click();
  await expect(tab.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  await tab.close();
  await returnTo(page);
}

/** Like an expired session: the login page, nothing of the account left. */
async function expectLoginPage(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/login(\?.*)?$/);
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
}

test("signed out elsewhere: the account page gives way to the login page", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/account");
  await expect(page.getByRole("button", { name: "Abmelden" })).toBeVisible();

  await signOutElsewhereAndReturn(page);

  await expectLoginPage(page);
  await expect(page.getByRole("button", { name: "Abmelden" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Konto löschen" })).toHaveCount(
    0,
  );
});

test("signed out elsewhere: the pantry no longer shows its ingredients", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  const row = page.getByRole("button", { name: "Reis entfernen" });
  await expect(row).toBeVisible();

  await signOutElsewhereAndReturn(page);

  await expectLoginPage(page);
  await expect(row).toHaveCount(0);
});

test("signed out elsewhere: the archive no longer shows its recipes", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Milchreis");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name: "Milchreis" })).toBeVisible();
  await page.goto("/recipes");
  const card = page.getByRole("link", { name: "Milchreis", exact: true });
  await expect(card).toBeVisible();

  await signOutElsewhereAndReturn(page);

  await expectLoginPage(page);
  await expect(card).toHaveCount(0);
});

// Signed in elsewhere, the login page leads on like after a login of its own: to the
// remembered page, otherwise to the pantry.
for (const [path, target, heading] of [
  ["/login", /\/pantry$/, "Vorrat"],
  ["/login?returnTo=%2Frecipes&expired=1", /\/recipes$/, "Rezeptarchiv"],
] as const) {
  test(`signed in elsewhere: ${path} does not keep its form`, async ({
    page,
    browser,
  }) => {
    const email = uniqueEmail();
    const elsewhere = await browser.newContext();
    await register(await elsewhere.newPage(), email);
    await elsewhere.close();
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();

    const tab = await page.context().newPage();
    await login(tab, email, PASSWORD);
    await expect(tab.getByRole("heading", { name: "Vorrat" })).toBeVisible();
    await tab.close();
    await returnTo(page);

    await expect(
      page.getByRole("banner").getByRole("link", { name: "Konto" }),
    ).toBeVisible();
    await expect(page.getByLabel("Passwort", { exact: true })).toHaveCount(0);
    await expect(page).toHaveURL(target);
    await expect(
      page.getByRole("heading", { name: heading, level: 1 }),
    ).toBeVisible();
  });
}
