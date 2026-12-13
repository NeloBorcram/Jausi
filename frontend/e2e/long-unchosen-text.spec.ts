import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// The message about typed ingredient text quotes it; a long word in it must wrap instead
// of widening the page (NFR-01, WCAG 1.4.4 and 1.4.10).

const UNKNOWN = "Donaudampfschiff".repeat(6);

/** Types unknown text, saves and checks that the message does not widen the page. */
async function expectMessageWraps(page: Page, textSize: string): Promise<void> {
  const field = page.getByRole("combobox", { name: "Zutat" });
  await expect(field).toBeVisible();
  await page.evaluate((size) => {
    document.documentElement.style.fontSize = size;
  }, textSize);
  await field.fill(UNKNOWN);
  await expect(page.getByText("Zutat nicht im Katalog")).toBeVisible();
  await page.getByRole("button", { name: "Speichern" }).click();
  const alert = page.getByRole("alert").filter({ hasText: UNKNOWN });
  await expect(alert).toBeVisible();

  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect.soft(scroll, "page width").toBeLessThanOrEqual(client);
  const box = (await alert.boundingBox())!;
  expect
    .soft(box.x + box.width, "right edge of the message")
    .toBeLessThanOrEqual(client);
}

for (const { width, textSize } of [
  { width: 360, textSize: "100%" },
  { width: 320, textSize: "200%" },
]) {
  test.describe(`at ${width}px and ${textSize} text size`, () => {
    test.use({ viewport: { width, height: 740 } });

    test("the message wraps when creating a recipe", async ({ page }) => {
      await register(page, uniqueEmail());
      await page.goto("/recipes/new");

      await expectMessageWraps(page, textSize);
    });

    test("the message wraps when editing a recipe", async ({ page }) => {
      await register(page, uniqueEmail());
      await page.goto("/recipes/new");
      await page.getByLabel("Name", { exact: true }).fill("Reisbrei");
      await addIngredient(page, "Reis");
      await page
        .getByRole("textbox", { name: "Zubereitung", exact: true })
        .fill("Kochen.");
      await page.getByRole("button", { name: "Speichern" }).click();
      await page.getByRole("link", { name: "Zutaten bearbeiten" }).click();

      await expectMessageWraps(page, textSize);
    });
  });
}
