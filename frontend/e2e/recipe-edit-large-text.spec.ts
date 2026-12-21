import { expect, test, type Locator, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Issue #241 step 2: 320 px at 200 % text, edit cards open: names never letter by letter,
// nothing overlaps, no side scroll.

async function box(target: Locator) {
  const b = await target.boundingBox();
  expect(b, "element has a box").not.toBeNull();
  return b!;
}

async function prepare(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Kaiserschmarrn");
  for (const name of ["Paprikapulver", "Ei"]) await addIngredient(page, name);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Mischen.\nBacken.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Kaiserschmarrn", level: 1 }),
  ).toBeVisible();
}

test("320 px at 200 % text: edit rows stacked, no overlap, no side scroll", async ({
  page,
}) => {
  await prepare(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await page.getByRole("button", { name: "Zutaten bearbeiten" }).click();
  await page.getByRole("button", { name: "Zubereitung bearbeiten" }).click();
  const card = page.locator("[data-testid='ingredients-card']");
  for (const name of ["Paprikapulver", "Ei"]) {
    const label = await box(card.getByText(name, { exact: true }));
    const amount = await box(card.getByLabel(`Menge für ${name}`));
    const unit = await box(card.getByLabel(`Einheit für ${name}`));
    const remove = await box(
      card.getByRole("button", { name: `${name} entfernen` }),
    );
    expect(amount.y, "amount below the name").toBeGreaterThanOrEqual(
      label.y + label.height - 1,
    );
    expect(unit.x, "unit right of amount").toBeGreaterThanOrEqual(
      amount.x + amount.width - 1,
    );
    // Card layout: the remove button sits at the top right, next to the name.
    expect(remove.y, "remove on the name line").toBeLessThanOrEqual(amount.y);
    expect(label.x + label.width, "name left of remove").toBeLessThanOrEqual(
      remove.x + 1,
    );
    // Not one letter per line: the name box is wide enough for several letters.
    expect(label.width).toBeGreaterThan(3 * 32);
  }
  // The text field keeps its numbers in line with the text.
  const prep = page.locator("[data-testid='preparation-card']");
  const field = await box(prep.locator("textarea"));
  const numbers = await box(prep.locator("[data-testid='line-numbers']"));
  expect(numbers.height).toBeLessThanOrEqual(field.height);
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, "no side scroll").toBeLessThanOrEqual(client);
});
