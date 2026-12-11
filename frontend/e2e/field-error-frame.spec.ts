import { expect, test, type Locator, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// NFR-04, WCAG 3.3.1: a field with an error is marked with aria-invalid and a red frame,
// until the person edits that field.

// --danger in src/style.css
const DANGER = "rgb(163, 38, 42)";

async function expectMarked(field: Locator): Promise<void> {
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveCSS("border-top-color", DANGER);
}

async function expectUnmarked(field: Locator): Promise<void> {
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
  await expect(field).not.toHaveCSS("border-top-color", DANGER);
}

test("recipe form: missing ingredients mark the ingredient field", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Omelett");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");

  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: "Zutaten: Bitte ausfüllen." }),
  ).toBeVisible();
  const field = page.getByRole("combobox", { name: "Zutat" });
  await expectMarked(field);

  await addIngredient(page, "Ei");
  await expectUnmarked(field);
});

async function submitInvalidRegistration(page: Page) {
  await page.goto("/register");
  const email = page.getByLabel("E-Mail-Adresse");
  const password = page.getByLabel("Passwort", { exact: true });
  await email.fill("keine-adresse");
  await password.fill("kurz");
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expectMarked(email);
  await expectMarked(password);
  return { email, password };
}

for (const [edited, other] of [
  ["email", "password"],
  ["password", "email"],
] as const) {
  test(`register: editing the ${edited} field removes only its frame`, async ({
    page,
  }) => {
    const fields = await submitInvalidRegistration(page);

    await fields[edited].press("End");
    await fields[edited].pressSequentially("x");

    // Leave the field, so the focus style does not matter.
    await fields[edited].blur();
    await expectUnmarked(fields[edited]);
    await expectMarked(fields[other]);
  });
}

async function openDeletion(page: Page): Promise<Locator> {
  await register(page, uniqueEmail());
  await page
    .getByRole("banner")
    .getByRole("link", { name: "Konto", exact: true })
    .click();
  await page.getByRole("button", { name: "Konto löschen" }).click();
  return page.getByLabel("Zur Bestätigung dein Passwort eingeben");
}

test("account deletion: editing after an empty password removes the frame", async ({
  page,
}) => {
  const field = await openDeletion(page);
  await page.getByRole("button", { name: "Weiter" }).click();
  await expectMarked(field);

  await field.pressSequentially("x");

  await expectUnmarked(field);
});

test("account deletion: editing after a wrong password removes the frame", async ({
  page,
}) => {
  const field = await openDeletion(page);
  await field.fill("falsches-Passwort-1");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page
    .getByRole("button", { name: "Ja, Konto endgültig löschen" })
    .click();
  await expectMarked(field);

  await field.pressSequentially("x");

  await expectUnmarked(field);
});
