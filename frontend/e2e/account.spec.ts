import { expect, test } from "@playwright/test";
import { login, PASSWORD, register, uniqueEmail } from "./helpers";

test("failed login shows one generic message (US-24)", async ({ page }) => {
  await login(page, uniqueEmail(), "falsches-Passwort-1");
  await expect(page.getByRole("alert")).toHaveText(
    "E-Mail oder Passwort falsch",
  );
  await expect(page).toHaveURL(/\/login$/);
});

test("logout returns to login and protected pages redirect (US-24)", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.getByRole("link", { name: "Konto" }).click();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login$/);

  for (const path of ["/pantry", "/recipes", "/account"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("account deletion removes the credentials (US-26)", async ({ page }) => {
  const email = uniqueEmail();
  await register(page, email);
  await page.getByRole("link", { name: "Konto" }).click();
  await page.getByRole("button", { name: "Konto löschen" }).click();
  await page
    .getByLabel("Zur Bestätigung dein Passwort eingeben")
    .fill(PASSWORD);
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByText("Konto wirklich löschen?")).toBeVisible();
  await page
    .getByRole("button", { name: "Ja, Konto endgültig löschen" })
    .click();
  await expect(page).toHaveURL(/\/login$/);

  await login(page, email);
  await expect(page.getByRole("alert")).toHaveText(
    "E-Mail oder Passwort falsch",
  );
});

// Bug: the 401 of the session check races the first navigation; while the router is still at the
// start location the route does not count as public, so a logged-out visitor is sent to /login.
test.fixme("a direct link to /register shows the registration page (US-01)", async ({
  page,
}) => {
  await page.goto("/register");
  await expect(
    page.getByRole("heading", { name: "Konto anlegen" }),
  ).toBeVisible();
});
