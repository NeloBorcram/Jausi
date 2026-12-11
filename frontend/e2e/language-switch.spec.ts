import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  LANGUAGE_BUTTON,
  PASSWORD,
  chooseLanguage,
  languageButton,
  languageOption,
  register,
  uniqueEmail,
} from "./helpers";

// Issue #180 part 1, moved to the header by #199: the language button "DE ▾" / "EN ▾"
// replaces the switch "Deutsch | English" below the login and register form.

async function expectLang(page: Page, lang: "de" | "en") {
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
}

test("no language switch below the form any more (#199)", async ({ page }) => {
  for (const path of ["/login", "/register"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const main = page.getByRole("main");
    await expect(main.getByRole("button", { name: "English" })).toHaveCount(0);
    await expect(main.getByRole("button", { name: "Deutsch" })).toHaveCount(0);
    await expect(main.getByRole("radio")).toHaveCount(0);
    await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.de);
  }
});

test("the button on /login changes texts and <html lang>", async ({ page }) => {
  await page.goto("/login");
  await expectLang(page, "de");
  await chooseLanguage(page, "English");
  await expectLang(page, "en");
  await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.en);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveTitle(/Sign in/);

  // Back with the keyboard.
  await languageButton(page).focus();
  await page.keyboard.press("Enter");
  const deutsch = await languageOption(page, "Deutsch");
  await deutsch.focus();
  await page.keyboard.press("Enter");
  await expectLang(page, "de");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
});

test("the button is on /register as well", async ({ page }) => {
  await page.goto("/register");
  await chooseLanguage(page, "English");
  await expectLang(page, "en");
  await expect(
    page.getByRole("heading", { name: "Konto anlegen" }),
  ).toHaveCount(0);
});

test("the choice stays after a reload and after signing in", async ({
  page,
}) => {
  const email = uniqueEmail();
  await register(page, email);
  // A new visit without session; the stored choice is still empty here.
  await page.context().clearCookies();
  await page.goto("/login");
  await expectLang(page, "de");

  await chooseLanguage(page, "English");
  await page.reload();
  await expectLang(page, "en");
  await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.en);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await expectLang(page, "en");
  await expect(page.getByRole("heading", { name: "Vorrat" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.en);
});

test.describe("browser language English, no stored choice", () => {
  test.use({ locale: "en-US" });

  test("shows English and has no serious axe violations", async ({ page }) => {
    await page.goto("/login");
    await expectLang(page, "en");
    await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.en);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    for (const path of ["/login", "/register"]) {
      await page.goto(path);
      await expectLang(page, "en");
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(
        violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.help}`),
        path,
      ).toEqual([]);
    }
  });
});
