import { expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

export const PASSWORD = "e2e-Passwort-123";

export function uniqueEmail(): string {
  return `e2e-${randomUUID()}@example.org`;
}

/**
 * Opens the registration page through the navigation. A direct request for /register
 * is covered by a separate test (see e2e/account.spec.ts).
 */
export async function openRegister(page: Page): Promise<void> {
  await page.goto("/login");
  await page
    .getByRole("navigation", { name: "Hauptnavigation" })
    .getByRole("link", { name: "Konto anlegen" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Konto anlegen" }),
  ).toBeVisible();
}

export async function register(page: Page, email: string): Promise<void> {
  await openRegister(page);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort").fill(PASSWORD);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort").fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
}

/** Types the exact name into an ingredient input and confirms it with Enter. */
export async function addIngredient(page: Page, name: string): Promise<void> {
  const input = page.getByRole("combobox", { name: "Zutat" });
  await input.fill(name);
  await page.getByRole("option", { name, exact: true }).first().waitFor();
  await input.press("Enter");
}

/** The offline badge in the page header (US-30). */
export function offlineBadge(page: Page) {
  return page.getByRole("banner").getByRole("button", {
    name: "Keine Verbindung, nur lesen. Erklärung anzeigen",
  });
}
