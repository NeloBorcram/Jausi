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

    // Issue #175: eye icon inside the field on the right, not a text button beside it.
    test("toggle is an eye icon without visible text, icon changes on click", async ({
      page,
    }) => {
      await page.goto(path);
      const button = page.getByRole("button", { name: "Passwort anzeigen" });
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await expect(button.locator("svg")).toHaveCount(1);
      expect((await button.innerText()).trim()).toBe("");
      const eye = await button.locator("svg").innerHTML();

      await button.click();
      const hide = page.getByRole("button", { name: "Passwort verbergen" });
      await expect(hide).toHaveAttribute("aria-pressed", "true");
      await expect(hide.locator("svg")).toHaveCount(1);
      expect((await hide.innerText()).trim()).toBe("");
      expect(await hide.locator("svg").innerHTML()).not.toBe(eye);
    });

    for (const width of [320, 360, 390, 1280]) {
      test(`at ${width} px the icon sits inside the field on the right, 44 px target`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 740 });
        await page.goto(path);
        for (let i = 0; i < 2; i++) {
          const input = (await field(page).boundingBox())!;
          const box = (await toggle(page).boundingBox())!;
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
          // Same row as the field, not wrapped below it.
          const middle = box.y + box.height / 2;
          expect(middle).toBeGreaterThan(input.y);
          expect(middle).toBeLessThan(input.y + input.height);
          // At the right edge of the field, inside it.
          expect(box.x + box.width).toBeLessThanOrEqual(
            input.x + input.width + 1,
          );
          expect(box.x + box.width).toBeGreaterThanOrEqual(
            input.x + input.width - 8,
          );
          expect(box.x).toBeGreaterThan(input.x + input.width / 2);
          await toggle(page).click();
        }
      });
    }

    test("the text in the field does not run under the icon", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 740 });
      await page.goto(path);
      const input = (await field(page).boundingBox())!;
      const box = (await toggle(page).boundingBox())!;
      const paddingRight = await field(page).evaluate((el) =>
        parseFloat(getComputedStyle(el).paddingRight),
      );
      expect(input.x + input.width - paddingRight).toBeLessThanOrEqual(
        box.x + 1,
      );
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

test("register at 320 px: hint and error follow the field directly, not the toggle", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/register");
  await page.getByLabel("E-Mail-Adresse").fill(uniqueEmail());
  const passwordField = page.getByLabel("Passwort", { exact: true });
  await passwordField.fill("kurz");
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(passwordField).toHaveAttribute("aria-invalid", "true");

  const input = (await passwordField.boundingBox())!;
  const toggle = (await page
    .getByRole("button", { name: "Passwort anzeigen" })
    .boundingBox())!;
  expect(toggle.y + toggle.height).toBeLessThanOrEqual(
    input.y + input.height + 1,
  );
  const hint = (await page.locator("#register-password-hint").boundingBox())!;
  const error = (await page.locator("#register-password-error").boundingBox())!;
  const below = Math.min(hint.y, error.y) - (input.y + input.height);
  expect(below).toBeGreaterThanOrEqual(0);
  expect(below).toBeLessThanOrEqual(16);
});
