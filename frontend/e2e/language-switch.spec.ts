import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, register, uniqueEmail } from "./helpers";

// Issue #180 part 1: switch "Deutsch | English" on /login and /register.

/** One option of the language switch: a toggle button (aria-pressed) or a radio. */
function option(page: Page, name: "Deutsch" | "English") {
  return page
    .getByRole("button", { name, exact: true })
    .or(page.getByRole("radio", { name, exact: true }));
}

async function expectChosen(page: Page, name: "Deutsch" | "English") {
  const chosen = option(page, name);
  const other = option(page, name === "Deutsch" ? "English" : "Deutsch");
  for (const [locator, value] of [
    [chosen, "true"],
    [other, "false"],
  ] as const) {
    const state =
      (await locator.getAttribute("aria-pressed")) ??
      (await locator.getAttribute("aria-checked")) ??
      String(await locator.isChecked());
    expect(state).toBe(value);
  }
}

async function expectLang(page: Page, lang: "de" | "en") {
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
}

test("the switch on /login changes texts and <html lang>, and is reachable", async ({
  page,
}) => {
  await page.goto("/login");
  await expectLang(page, "de");
  await expectChosen(page, "Deutsch");
  // Each option is labelled in its own language.
  await expect(option(page, "English")).toHaveAttribute("lang", "en");
  await expect(option(page, "Deutsch")).toHaveAttribute("lang", "de");
  for (const name of ["Deutsch", "English"] as const) {
    const box = (await option(page, name).boundingBox())!;
    expect(box.width, `${name} width`).toBeGreaterThanOrEqual(44);
    expect(box.height, `${name} height`).toBeGreaterThanOrEqual(44);
  }

  await option(page, "English").click();
  await expectLang(page, "en");
  await expectChosen(page, "English");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveTitle(/Sign in/);

  // Back with the keyboard.
  await option(page, "Deutsch").focus();
  await page.keyboard.press("Enter");
  await expectLang(page, "de");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
});

test("the switch is on /register as well", async ({ page }) => {
  await page.goto("/register");
  await option(page, "English").click();
  await expectLang(page, "en");
  await expect(
    page.getByRole("heading", { name: "Konto anlegen" }),
  ).toHaveCount(0);
  await expectChosen(page, "English");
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

  await option(page, "English").click();
  await page.reload();
  await expectLang(page, "en");
  await expectChosen(page, "English");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await expectLang(page, "en");
  await expect(page.getByRole("heading", { name: "Vorrat" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test.describe("browser language English, no stored choice", () => {
  test.use({ locale: "en-US" });

  test("shows English and has no serious axe violations", async ({ page }) => {
    await page.goto("/login");
    await expectLang(page, "en");
    await expectChosen(page, "English");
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
