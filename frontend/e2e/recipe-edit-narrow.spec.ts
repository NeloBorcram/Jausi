import { expect, test, type Locator } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// At 320 px the remove button of an ingredient row never stands on a line of its own,
// also with a long ingredient name (NFR-01, WCAG 1.4.10).

test.use({ viewport: { width: 320, height: 640 } });

const NAMES = ["Getrocknete Tomaten", "Sonnenblumenkerne", "Frühlingszwiebel"];

async function box(target: Locator) {
  return (await target.boundingBox())!;
}

/** The two elements share a line: their vertical ranges overlap. */
async function sameLine(a: Locator, b: Locator): Promise<boolean> {
  const [x, y] = [await box(a), await box(b)];
  return x.y < y.y + y.height && y.y < x.y + x.height;
}

test("the remove button shares its line with the name or the quantity", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Brot");
  for (const name of NAMES) await addIngredient(page, name);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Backen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("link", { name: "Zutaten bearbeiten" }).click();
  await expect(page).toHaveURL(/\/edit$/);

  for (const name of NAMES) {
    const label = page.getByText(name, { exact: true });
    const quantity = page.getByLabel(`Menge für ${name} (optional)`);
    const button = page.getByRole("button", { name: `${name} entfernen` });
    await expect(button).toBeVisible();
    expect
      .soft(
        (await sameLine(button, label)) || (await sameLine(button, quantity)),
        `${name}: remove button is not alone on its line`,
      )
      .toBe(true);
  }
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width, "no horizontal scrolling").toBeLessThanOrEqual(320);
});
