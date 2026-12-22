import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, uniqueEmail } from "./helpers";

// Issues #104 and #175 (US-23, US-24): "show password" toggle as an eye icon inside the
// field, after the GOV.UK password input. The tab order is checked in style-b-login.spec.ts.

const PATHS = ["/login", "/register"];

const field = (page: Page) => page.getByLabel("Passwort", { exact: true });
const toggle = (page: Page) =>
  page.getByRole("button", { name: /^Passwort (anzeigen|verbergen)$/ });

for (const path of PATHS) {
  test(`${path}: hidden by default, click shows and hides, value and autocomplete stay`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(field(page)).toHaveAttribute("type", "password");
    const autocomplete = await field(page).getAttribute("autocomplete");
    expect(autocomplete).toMatch(/password$/);
    await field(page).fill(PASSWORD);
    await expect(toggle(page)).toHaveCount(1);
    await expect(toggle(page)).toHaveAccessibleName("Passwort anzeigen");
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
    const eye = await toggle(page).locator("svg").innerHTML();

    await toggle(page).click();
    await expect(field(page)).toHaveAttribute("type", "text");
    await expect(field(page)).toHaveValue(PASSWORD);
    await expect(field(page)).toHaveAttribute("autocomplete", autocomplete!);
    await expect(toggle(page)).toHaveAccessibleName("Passwort verbergen");
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
    // The icon is the only visible sign of the state.
    expect(await toggle(page).locator("svg").innerHTML()).not.toBe(eye);

    await toggle(page).click();
    await expect(field(page)).toHaveAttribute("type", "password");
    await expect(field(page)).toHaveValue(PASSWORD);
    await expect(toggle(page)).toHaveAccessibleName("Passwort anzeigen");
  });
}

test("Enter and Space on the focused toggle switch it", async ({ page }) => {
  await page.goto("/login");
  await toggle(page).focus();
  await page.keyboard.press("Enter");
  await expect(field(page)).toHaveAttribute("type", "text");
  await expect(toggle(page)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(field(page)).toHaveAttribute("type", "password");
  await expect(toggle(page)).toBeFocused();
});

test("at 320 and 360 px the toggle is a 44 px target inside the field, clear of the text", async ({
  page,
}) => {
  for (const path of PATHS) {
    for (const width of [320, 360]) {
      const where = `${path} at ${width} px`;
      await page.setViewportSize({ width, height: 740 });
      await page.goto(path);
      await field(page).fill("x".repeat(60));
      for (let i = 0; i < 2; i++) {
        const input = (await field(page).boundingBox())!;
        const box = (await toggle(page).boundingBox())!;
        expect(box.width, where).toBeGreaterThanOrEqual(44);
        expect(box.height, where).toBeGreaterThanOrEqual(44);
        // Same row as the field, not wrapped below it, and not beside it.
        const middle = box.y + box.height / 2;
        expect(middle, where).toBeGreaterThan(input.y);
        expect(middle, where).toBeLessThan(input.y + input.height);
        expect(box.x + box.width, where).toBeLessThanOrEqual(
          input.x + input.width + 1,
        );
        // The text does not run under the icon.
        const paddingRight = await field(page).evaluate((el) =>
          parseFloat(getComputedStyle(el).paddingRight),
        );
        expect(input.x + input.width - paddingRight, where).toBeLessThanOrEqual(
          box.x + 1,
        );
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow, where).toBeLessThanOrEqual(0);
        await toggle(page).click();
      }
    }
  }
});

test("login: hidden again after submit and after leaving the page", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse").fill("keine@example.org");
  await field(page).fill(PASSWORD);
  await page.getByRole("button", { name: "Passwort anzeigen" }).click();
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(field(page)).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "Passwort anzeigen" }).click();
  await page
    .getByRole("link", { name: "Noch kein Konto? Jetzt anlegen" })
    .click();
  await expect(field(page)).toHaveAttribute("type", "password");
  await page.goBack();
  await expect(field(page)).toHaveAttribute("type", "password");
});

test("register at 320 px, rejected submit: hidden again, hint and error follow the field directly", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/register");
  await page.getByLabel("E-Mail-Adresse").fill(uniqueEmail());
  await field(page).fill("kurz");
  await toggle(page).click();
  await expect(field(page)).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(field(page)).toHaveAttribute("aria-invalid", "true");
  await expect(field(page)).toHaveAttribute("type", "password");

  const input = (await field(page).boundingBox())!;
  const eye = (await toggle(page).boundingBox())!;
  expect(eye.y + eye.height).toBeLessThanOrEqual(input.y + input.height + 1);
  const hint = (await page.locator("#register-password-hint").boundingBox())!;
  const error = (await page.locator("#register-password-error").boundingBox())!;
  const below = Math.min(hint.y, error.y) - (input.y + input.height);
  expect(below).toBeGreaterThanOrEqual(0);
  expect(below).toBeLessThanOrEqual(16);
});
