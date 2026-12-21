import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";

// Issue #241 step 2: long ingredient names in the edit rows, programmatic names of the row
// fields, and the screen reader message after saving a section.

const NAMES = ["Paprikapulver", "Vanillezucker"];

async function prepare(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Kaiserschmarrn");
  for (const name of NAMES) await addIngredient(page, name);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Mischen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Kaiserschmarrn", level: 1 }),
  ).toBeVisible();
}

for (const width of [360, 320]) {
  test(`long names at ${width}px: wrap cleanly, no overlap with the fields or remove`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    await prepare(page);
    await page.getByRole("button", { name: "Zutaten bearbeiten" }).click();
    const card = page.locator("[data-testid='ingredients-card']");
    const frame = (await card.boundingBox())!;
    for (const name of NAMES) {
      const unit = (await card
        .getByLabel(`Einheit für ${name}`)
        .boundingBox())!;
      const label = (await card
        .getByText(name, { exact: true })
        .boundingBox())!;
      const remove = (await card
        .getByRole("button", { name: `${name} entfernen` })
        .boundingBox())!;
      if (width === 360) expect(label.width).toBeGreaterThanOrEqual(100);
      // Card layout: name and remove button on top, the fields below the name.
      expect(unit.y).toBeGreaterThanOrEqual(label.y + label.height - 1);
      expect(remove.x).toBeGreaterThanOrEqual(label.x + label.width - 1);
      expect(remove.x + remove.width).toBeLessThanOrEqual(
        frame.x + frame.width,
      );
    }
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll).toBeLessThanOrEqual(client);
  });
}

test("row fields have programmatic names, axe finds nothing (DE and EN)", async ({
  page,
}) => {
  await prepare(page);
  await page.getByRole("button", { name: "Zutaten bearbeiten" }).click();
  const card = page.locator("[data-testid='ingredients-card']");
  await expect(
    card.getByRole("textbox", { name: "Menge für Paprikapulver" }),
  ).toBeVisible();
  await expect(
    card.getByRole("combobox", { name: "Einheit für Paprikapulver" }),
  ).toBeVisible();
  await expect(
    card.getByRole("button", { name: "Paprikapulver entfernen" }),
  ).toBeVisible();
  const de = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(de.violations.map((v) => v.id)).toEqual([]);

  await chooseLanguage(page, "English");
  await expect(
    card.getByRole("button", { name: /^Remove / }).first(),
  ).toBeVisible();
  const en = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(en.violations.map((v) => v.id)).toEqual([]);
});

test("saving a section announces it and returns the focus", async ({
  page,
}) => {
  await prepare(page);
  const status = page.getByRole("status").filter({ hasText: "gespeichert" });
  await page.getByRole("button", { name: "Zutaten bearbeiten" }).click();
  await page.getByRole("button", { name: "Zubereitung bearbeiten" }).click();
  const prep = page.locator("[data-testid='preparation-card']");
  await prep
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Offen gelassen.");
  const card = page.locator("[data-testid='ingredients-card']");
  await card.getByLabel("Menge für Paprikapulver").fill("2");
  await card.getByRole("button", { name: "Speichern" }).click();
  await expect(status).toHaveText("Zutaten gespeichert");
  await expect(
    page.getByRole("button", { name: "Zutaten bearbeiten" }),
  ).toBeFocused();
  await expect(
    prep.getByRole("textbox", { name: "Zubereitung", exact: true }),
  ).toHaveValue("Offen gelassen.");
  await prep.getByRole("button", { name: "Speichern" }).click();
  await expect(status).toHaveText("Zubereitung gespeichert");
});
