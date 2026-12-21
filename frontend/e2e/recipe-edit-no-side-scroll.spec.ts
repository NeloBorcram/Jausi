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

const LINE_200 = "Donaudampfschifffahrtskapitaen".repeat(7).slice(0, 200);

for (const width of [1280, 320]) {
  test(`200 characters without spaces pasted into the preparation at ${width}px: no side scroll`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await prepare(page);
    await page.getByRole("button", { name: "Zubereitung bearbeiten" }).click();
    const field = page
      .locator("[data-testid='preparation-card']")
      .getByRole("textbox", { name: "Zubereitung", exact: true });
    await field.fill(LINE_200);
    const m = await field.evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
    }));
    expect(m.scroll).toBeLessThanOrEqual(m.client);
    const p = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(p.scroll, "page width").toBeLessThanOrEqual(p.client);
  });

  test(`recipe view with a 200 character line and a long name at ${width}px: wraps, no side scroll`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await register(page, uniqueEmail());
    await page.goto("/recipes/new");
    const name = LINE_200.slice(0, 100);
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page
      .getByRole("textbox", { name: "Zubereitung", exact: true })
      .fill(LINE_200);
    const input = page.getByRole("combobox", { name: "Zutat" });
    await input.fill("Reis");
    await page
      .getByRole("option", { name: "Reis", exact: true })
      .first()
      .waitFor();
    await input.press("Enter");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    const p = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(p.scroll, "page width").toBeLessThanOrEqual(p.client);
    for (const el of [
      page.getByRole("heading", { name, level: 1 }),
      page.locator("ol.steps .step-text").first(),
    ]) {
      const fits = await el.evaluate(
        (node) => node.scrollWidth <= node.clientWidth + 1,
      );
      expect(fits, "text wraps inside its box").toBe(true);
    }
  });
}
