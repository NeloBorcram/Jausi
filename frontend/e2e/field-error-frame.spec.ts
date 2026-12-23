import { expect, test, type Locator } from "@playwright/test";
import {
  addIngredient,
  openAccountPage,
  register,
  startAccountDeletion,
  uniqueEmail,
} from "./helpers";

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

test("register: editing a field removes only its own frame; the password error stands below the hint", async ({
  page,
}) => {
  await page.goto("/register");
  const email = page.getByLabel("E-Mail-Adresse");
  const password = page.getByLabel("Passwort", { exact: true });
  const submit = page.getByRole("button", { name: "Konto anlegen" });
  await email.fill("keine-adresse");
  await password.fill("kurz");

  for (const [edited, other] of [
    [email, password],
    [password, email],
  ] as const) {
    await submit.click();
    await expectMarked(edited);
    await expectMarked(other);
    const hint = (await page.locator("#register-password-hint").boundingBox())!;
    const error = (await page
      .locator("#register-password-error")
      .boundingBox())!;
    // 1 px tolerance for sub-pixel rounding.
    expect(error.y).toBeGreaterThanOrEqual(hint.y + hint.height - 1);

    await edited.press("End");
    await edited.pressSequentially("x");
    // Leave the field, so the focus style does not matter.
    await edited.blur();
    await expectUnmarked(edited);
    await expectMarked(other);
  }
});

test("account deletion: editing after an empty and after a wrong password removes the frame", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await openAccountPage(page);
  await startAccountDeletion(page);
  const field = page.getByLabel("Passwort zur Bestätigung eingeben");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expectMarked(field);
  await field.pressSequentially("x");
  await expectUnmarked(field);

  await field.fill("falsches-Passwort-1");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page
    .getByRole("button", { name: "Ja, Konto endgültig löschen" })
    .click();
  await expectMarked(field);
  await field.pressSequentially("x");
  await expectUnmarked(field);
});
