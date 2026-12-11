import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  openAccountPage,
  PASSWORD,
  register,
  startAccountDeletion,
  uniqueEmail,
} from "./helpers";

// US-26: the password step of the account deletion takes the focus and closes with Escape;
// a failed deletion reports at the button of the step.

const passwordField = (page: Page) =>
  page.getByLabel("Passwort zur Bestätigung eingeben");
// The button that opens the password step, inside the danger zone (#173).
const deleteButton = (page: Page) =>
  page.getByRole("button", { name: "Konto endgültig löschen", exact: true });
const confirmButton = (page: Page) =>
  page.getByRole("button", { name: "Ja, Konto endgültig löschen" });
/** Largest gap between a button and a message that still counts as next to it. */
const NEAR_PX = 100;

async function openPasswordStep(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await openAccountPage(page);
  await startAccountDeletion(page);
  await expect(passwordField(page)).toBeVisible();
}

async function toConfirmation(page: Page, password: string): Promise<void> {
  await passwordField(page).fill(password);
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(confirmButton(page)).toBeVisible();
}

/** Vertical gap in pixels between two elements; 0 when they overlap. */
async function gap(a: Locator, b: Locator): Promise<number> {
  const first = (await a.boundingBox())!;
  const second = (await b.boundingBox())!;
  return Math.max(
    0,
    second.y - (first.y + first.height),
    first.y - (second.y + second.height),
  );
}

test("the password step puts the focus into the password field", async ({
  page,
}) => {
  await openPasswordStep(page);
  await expect(passwordField(page)).toBeFocused();
});

test("Escape closes the password step", async ({ page }) => {
  await openPasswordStep(page);

  await page.keyboard.press("Escape");

  await expect(passwordField(page)).toHaveCount(0);
  await expect(deleteButton(page)).toBeFocused();
});

test("wrong password: message and focus at the password field, Escape closes", async ({
  page,
}) => {
  await openPasswordStep(page);
  await toConfirmation(page, "falsches-Passwort-1");

  await confirmButton(page).click();

  const message = page
    .getByRole("alert")
    .filter({ hasText: "Passwort falsch" });
  await expect(message).toBeInViewport();
  const next = page.getByRole("button", { name: "Weiter" });
  expect(await gap(message, next)).toBeLessThanOrEqual(NEAR_PX);
  await expect(passwordField(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(passwordField(page)).toHaveCount(0);
});

test("429: the message appears next to the confirm button", async ({
  page,
}) => {
  await openPasswordStep(page);
  await toConfirmation(page, PASSWORD);
  await page.route("**/api/account", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({
          status: 429,
          json: { error: { code: "TOO_MANY_ATTEMPTS" } },
        })
      : route.fallback(),
  );

  await confirmButton(page).click();

  const message = page
    .getByRole("alert")
    .filter({ hasText: "Zu viele Versuche." });
  await expect(message).toHaveCount(1);
  await expect(message).toBeInViewport();
  expect(await gap(message, confirmButton(page))).toBeLessThanOrEqual(NEAR_PX);
});
