import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  openAccountPage,
  PASSWORD,
  register,
  startAccountDeletion,
  uniqueEmail,
} from "./helpers";

// US-26: a failed account deletion reports at the button of its step and keeps the keyboard
// usable. Opening and cancelling the steps: account-page-redesign.spec.ts.

const passwordField = (page: Page) =>
  page.getByLabel("Passwort zur Bestätigung eingeben");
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

test("429 and a server error: the message appears in the dialog, next to the confirm button", async ({
  page,
}) => {
  await openPasswordStep(page);
  await toConfirmation(page, PASSWORD);
  let answer = {
    status: 429,
    json: { error: { code: "TOO_MANY_ATTEMPTS", fields: [] as string[] } },
  };
  await page.route("**/api/account", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill(answer)
      : route.fallback(),
  );

  for (const [status, code, text] of [
    [
      429,
      "TOO_MANY_ATTEMPTS",
      "Zu viele Versuche. Bitte später erneut versuchen.",
    ],
    [
      500,
      "UNKNOWN",
      "Konto konnte nicht gelöscht werden. Bitte später erneut versuchen.",
    ],
  ] as const) {
    answer = { status, json: { error: { code, fields: [] } } };
    await confirmButton(page).click();

    const message = page.getByRole("dialog").getByRole("alert");
    await expect(message).toHaveText(text);
    await expect(message).toBeInViewport();
    expect(await gap(message, confirmButton(page))).toBeLessThanOrEqual(
      NEAR_PX,
    );
  }
});
