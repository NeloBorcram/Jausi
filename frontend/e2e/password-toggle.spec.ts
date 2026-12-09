import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, uniqueEmail } from "./helpers";

// Issue #104 (US-23, US-24): "show password" toggle, after the GOV.UK password input.

for (const path of ["/login", "/register"]) {
  test.describe(`${path}`, () => {
    const field = (page: Page) => page.getByLabel("Passwort", { exact: true });
    const toggle = (page: Page) =>
      page.getByRole("button", { name: /^Passwort (anzeigen|verbergen)$/ });

    test("is hidden by default, toggle is a button of at least 44 px", async ({
      page,
    }) => {
      await page.goto(path);
      await expect(field(page)).toHaveAttribute("type", "password");
      const button = page.getByRole("button", { name: "Passwort anzeigen" });
      await expect(button).toHaveCount(1);
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    });

    test("click shows and hides, value and autocomplete stay", async ({
      page,
    }) => {
      await page.goto(path);
      const autocomplete = await field(page).getAttribute("autocomplete");
      expect(autocomplete).toMatch(/password$/);
      await field(page).fill(PASSWORD);

      await toggle(page).click();
      await expect(field(page)).toHaveAttribute("type", "text");
      await expect(field(page)).toHaveValue(PASSWORD);
      await expect(
        page.getByRole("button", { name: "Passwort verbergen" }),
      ).toBeVisible();
      await expect(field(page)).toHaveAttribute("autocomplete", autocomplete!);

      await toggle(page).click();
      await expect(field(page)).toHaveAttribute("type", "password");
      await expect(field(page)).toHaveValue(PASSWORD);
      await expect(
        page.getByRole("button", { name: "Passwort anzeigen" }),
      ).toBeVisible();
    });

    test("Enter and Space on the focused toggle switch it", async ({
      page,
    }) => {
      await page.goto(path);
      await toggle(page).focus();
      await page.keyboard.press("Enter");
      await expect(field(page)).toHaveAttribute("type", "text");
      await expect(toggle(page)).toBeFocused();
      await page.keyboard.press("Space");
      await expect(field(page)).toHaveAttribute("type", "password");
      await expect(toggle(page)).toBeFocused();
    });

    test("the toggle is reachable by Tab right after the field", async ({
      page,
    }) => {
      await page.goto(path);
      await field(page).focus();
      await page.keyboard.press("Tab");
      await expect(toggle(page)).toBeFocused();
    });

    test("no horizontal overflow at 360 px, shown or hidden", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(path);
      await field(page).fill("x".repeat(60));
      for (let i = 0; i < 2; i++) {
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        await toggle(page).click();
      }
    });
  });
}

test("login: hidden again after submit and after leaving the page", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse").fill("keine@example.org");
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Passwort anzeigen" }).click();
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("Passwort", { exact: true })).toHaveAttribute(
    "type",
    "password",
  );

  await page.getByRole("button", { name: "Passwort anzeigen" }).click();
  await page
    .getByRole("link", { name: "Noch kein Konto? Jetzt anlegen" })
    .click();
  await expect(page.getByLabel("Passwort", { exact: true })).toHaveAttribute(
    "type",
    "password",
  );
  await page.goBack();
  await expect(page.getByLabel("Passwort", { exact: true })).toHaveAttribute(
    "type",
    "password",
  );
});

test("register: hidden again after a rejected submit", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("E-Mail-Adresse").fill(uniqueEmail());
  await page.getByLabel("Passwort", { exact: true }).fill("kurz");
  await page.getByRole("button", { name: "Passwort anzeigen" }).click();
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(page.getByLabel("Passwort", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByLabel("Passwort", { exact: true })).toHaveAttribute(
    "type",
    "password",
  );
});
