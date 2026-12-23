import { expect, test, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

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

// The recipe page uses the same field and message (IngredientInput).
test("create form: the message wraps at 360 px and at 320 px with 200 % text", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  for (const { width, textSize } of [
    { width: 360, textSize: "100%" },
    { width: 320, textSize: "200%" },
  ]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/recipes/new");
    await expectMessageWraps(page, textSize);
  }
});
