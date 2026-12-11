import { expect, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

export const PASSWORD = "e2e-Passwort-123";

export function uniqueEmail(): string {
  return `e2e-${randomUUID()}@example.org`;
}

/**
 * Opens the registration page through the link below the login form. A direct request for /register
 * is covered by a separate test (see e2e/account.spec.ts).
 */
export async function openRegister(page: Page): Promise<void> {
  await page.goto("/login");
  await page
    .getByRole("link", { name: "Noch kein Konto? Jetzt anlegen" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Konto anlegen" }),
  ).toBeVisible();
}

export async function register(page: Page, email: string): Promise<void> {
  await openRegister(page);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
}

/** Types the exact name into an ingredient input and confirms it with Enter. */
export async function addIngredient(page: Page, name: string): Promise<void> {
  const input = page.getByRole("combobox", { name: "Zutat" });
  await input.fill(name);
  await page.getByRole("option", { name, exact: true }).first().waitFor();
  await input.press("Enter");
}

/**
 * A remove button shows only a trash icon, in a visible frame of at least 44 x 44 px.
 * Its accessible name comes from the label, the icon is hidden from screen readers.
 */
export async function expectTrashButton(button: Locator): Promise<void> {
  await expect(button).toHaveText("");
  const icon = button.locator("svg");
  await expect(icon).toHaveCount(1);
  await expect(icon).toBeVisible();
  await expect(
    button.locator('svg[aria-hidden="true"], [aria-hidden="true"] svg'),
  ).toHaveCount(1);
  const box = (await button.boundingBox())!;
  expect(box.width, "button width").toBeGreaterThanOrEqual(44);
  expect(box.height, "button height").toBeGreaterThanOrEqual(44);
  const frame = await button.evaluate((el) => {
    const style = getComputedStyle(el);
    return ["top", "right", "bottom", "left"].map((side) => ({
      width: parseFloat(style.getPropertyValue(`border-${side}-width`)),
      style: style.getPropertyValue(`border-${side}-style`),
      color: style.getPropertyValue(`border-${side}-color`),
    }));
  });
  for (const side of frame) {
    expect(side.width, "frame width").toBeGreaterThanOrEqual(1);
    expect(side.style, "frame style").not.toBe("none");
    expect(side.color, "frame color").not.toBe("rgba(0, 0, 0, 0)");
  }
}

/** The offline badge in the page header (US-30). */
export function offlineBadge(page: Page, lang: "de" | "en" = "de") {
  return page.getByRole("banner").getByRole("button", {
    name:
      lang === "de"
        ? "Offline – nur lesen. Erklärung anzeigen"
        : "Offline – read only. Show explanation",
  });
}

/**
 * The open offline popover (#159). Since #164 the badge also has a hidden
 * description with the same explanation, so texts of the popover are searched in here.
 * Matches by role attribute, so a closed popover counts as absent (hidden).
 */
export function offlinePopover(page: Page) {
  return page.locator('[role="note"]');
}

/** Accessible names of the language button in the header (#199). */
export const LANGUAGE_BUTTON = {
  de: "DE – Sprache: Deutsch",
  en: "EN – Language: English",
} as const;

/** The language button in the header (#199): a disclosure button, not role=menu. */
export function languageButton(page: Page): Locator {
  return page.getByRole("banner").getByRole("button", {
    name: new RegExp(`^(${LANGUAGE_BUTTON.de}|${LANGUAGE_BUTTON.en})$`),
  });
}

/** The list the language button controls, found through its aria-controls. */
export async function languageMenu(page: Page): Promise<Locator> {
  const id = await languageButton(page).getAttribute("aria-controls");
  expect(id, "aria-controls of the language button").toBeTruthy();
  return page.locator(`[id="${id}"]`);
}

/** One entry of the open language list, labelled in its own language. */
export async function languageOption(
  page: Page,
  name: "Deutsch" | "English",
): Promise<Locator> {
  const menu = await languageMenu(page);
  return menu
    .getByRole("link", { name, exact: true })
    .or(menu.getByRole("button", { name, exact: true }));
}

/** Chooses a language through the header button (#199). */
export async function chooseLanguage(
  page: Page,
  name: "Deutsch" | "English",
): Promise<void> {
  await languageButton(page).click();
  await (await languageOption(page, name)).click();
}

/** Accessible names of the header back button per visible word (#172 part 4). */
export const HEADER_BACK_LABEL = {
  Rezepte: "Zurück zu Rezepte",
  Rezept: "Zurück zum Rezept",
  Recipes: "Back to Recipes",
  Recipe: "Back to recipe",
} as const;

/**
 * The back button in the header (#172 part 4): visible "‹ Rezepte" or "‹ Rezept", with an
 * aria-label like "Zurück zu Rezepte" that contains the visible word (label in name). The
 * label tells it apart from the main navigation link "Rezepte".
 */
export function headerBack(
  page: Page,
  visible: keyof typeof HEADER_BACK_LABEL,
): Locator {
  return page
    .getByRole("banner")
    .getByRole("link", { name: HEADER_BACK_LABEL[visible], exact: true });
}

/** The avatar button in the header that opens the account menu (#173). */
export function accountMenuButton(page: Page, lang: "de" | "en" = "de") {
  return page.getByRole("banner").getByRole("button", {
    name: lang === "de" ? "Konto-Menü" : "Account menu",
    exact: true,
  });
}

/** Opens the account menu and chooses "Konto" / "Account": ends on /account. */
export async function openAccountPage(
  page: Page,
  lang: "de" | "en" = "de",
): Promise<void> {
  await accountMenuButton(page, lang).click();
  const id = await accountMenuButton(page, lang).getAttribute("aria-controls");
  await page
    .locator(`[id="${id}"]`)
    .getByRole("link", {
      name: lang === "de" ? "Konto" : "Account",
      exact: true,
    })
    .click();
  await page.waitForURL(/\/account$/);
}

/**
 * Starts deleting the account from the account page: opens the danger zone
 * ("Konto löschen …") and chooses "Konto endgültig löschen", which shows the
 * password step. Ends there, so the caller fills in the password.
 */
export async function startAccountDeletion(
  page: Page,
  lang: "de" | "en" = "de",
): Promise<void> {
  await page
    .getByRole("button", {
      name: lang === "de" ? "Konto löschen …" : "Delete account …",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", {
      name:
        lang === "de"
          ? "Konto endgültig löschen"
          : "Delete account permanently",
      exact: true,
    })
    .click();
}
