import { expect, test, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// Rule: text fields never scroll sideways. The preparation text wraps softly, also for
// long words without spaces; single-line fields may cut text but the page does not scroll.

const NO_SPACES = "Donaudampfschifffahrtskapitaen".repeat(12);
const WITH_SPACES = "Ein sehr langer Schritt mit vielen Wörtern ".repeat(12);

async function prepare(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Paprikareis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Reis kochen.");
  // A recipe needs an ingredient.
  const input = page.getByRole("combobox", { name: "Zutat" });
  await input.fill("Reis");
  await page
    .getByRole("option", { name: "Reis", exact: true })
    .first()
    .waitFor();
  await input.press("Enter");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Paprikareis", level: 1 }),
  ).toBeVisible();
}

for (const [width, zoom] of [
  [1280, 100],
  [320, 100],
  [320, 200],
] as const) {
  for (const [label, text] of [
    ["long text without spaces", NO_SPACES],
    ["long text with spaces", WITH_SPACES],
  ] as const) {
    test(`preparation field at ${width}px, ${zoom} % text, ${label}: no side scroll`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await prepare(page);
      await page.evaluate((percent) => {
        document.documentElement.style.fontSize = `${percent}%`;
      }, zoom);
      await page
        .getByRole("button", { name: "Zubereitung bearbeiten" })
        .click();
      const field = page
        .locator("[data-testid='preparation-card']")
        .getByRole("textbox", { name: "Zubereitung", exact: true });
      await field.fill(text);
      const m = await field.evaluate((el) => {
        const t = el as HTMLTextAreaElement;
        return {
          scroll: t.scrollWidth,
          client: t.clientWidth,
          overflowX: getComputedStyle(t).overflowX,
        };
      });
      expect(m.scroll, "text field scrollWidth").toBeLessThanOrEqual(m.client);
      expect(["auto", "scroll"]).not.toContain(m.overflowX);
      const page_ = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(page_.scroll, "page width").toBeLessThanOrEqual(page_.client);
    });
  }
}

test("single-line fields: long text does not make the page scroll sideways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await prepare(page);
  await page.getByRole("button", { name: "Rezept bearbeiten" }).click();
  await page
    .locator("[data-testid='recipe-head']")
    .getByLabel("Name", { exact: true })
    .fill(NO_SPACES.slice(0, 100));
  await page.getByRole("button", { name: "Zutaten bearbeiten" }).click();
  await page
    .locator("[data-testid='ingredients-card']")
    .getByRole("combobox", { name: "Zutat" })
    .fill(NO_SPACES.slice(0, 100));
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(client);
});
