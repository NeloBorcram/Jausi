import { expect, test, type Page } from "@playwright/test";
import {
  accountMenuButton,
  addIngredient,
  createRecipe,
  login,
  PASSWORD,
  register,
  uniqueEmail,
  pantryTick,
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

test("signed out elsewhere: pantry, archive and account page give way to the login page", async ({
  page,
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await addIngredient(page, "Reis");
  const row = pantryTick(page, "Reis");
  await expect(row).toBeVisible();
  await createRecipe(page, "Milchreis", ["Reis"]);
  const card = page.getByRole("link", { name: "Milchreis", exact: true });
  const signOut = page.getByRole("button", { name: "Abmelden" });

  for (const [path, content] of [
    ["/pantry", row],
    ["/recipes", card],
    ["/account", signOut],
  ] as const) {
    await page.goto(path);
    await expect(content).toBeVisible();

    await signOutElsewhereAndReturn(page);

    await expectLoginPage(page);
    await expect(content, path).toHaveCount(0);
    await login(page, email);
    await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  }
});

// Signed in elsewhere, the login page leads on like after a login of its own. Without a
// remembered page it leads to the pantry: session-recheck.spec.ts.
test("signed in elsewhere: the login page leads on to the remembered page", async ({
  page,
  browser,
}) => {
  const email = uniqueEmail();
  const elsewhere = await browser.newContext();
  await register(await elsewhere.newPage(), email);
  await elsewhere.close();
  await page.goto("/login?returnTo=%2Frecipes&expired=1");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();

  const tab = await page.context().newPage();
  await login(tab, email, PASSWORD);
  await expect(tab.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  await tab.close();
  await returnTo(page);

  await expect(accountMenuButton(page)).toBeVisible();
  await expect(page.getByLabel("Passwort", { exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/recipes$/);
  await expect(
    page.getByRole("heading", { name: "Rezeptarchiv", level: 1 }),
  ).toBeVisible();
});
