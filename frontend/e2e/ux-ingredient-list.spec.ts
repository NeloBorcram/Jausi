import { expect, test, type Locator, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Ingredient list of the recipe view (US-05): quantity left in a fixed column ("–" without
// a quantity), then the name, the matching status at the right (US-09).

const SMALL = { width: 320, height: 640 };
const PHONE = { width: 360, height: 740 };
const NONE = "–";
const LONG_QUANTITY = "ungefähr ein halbes Päckchen, weich";
const UNBROKEN_QUANTITY = "x".repeat(50);

type Line = { name: string; quantity?: string; status: "✓ da" | "fehlt" };

const LINES: Line[] = [
  { name: "Reis", quantity: "40 g", status: "✓ da" },
  { name: "Salz", status: "fehlt" },
  { name: "Butter", quantity: LONG_QUANTITY, status: "fehlt" },
];
const WIDE_LINES: Line[] = [
  { name: "Sonnenblumenkerne", quantity: UNBROKEN_QUANTITY, status: "fehlt" },
  { name: "Getrocknete Tomaten", quantity: LONG_QUANTITY, status: "✓ da" },
  { name: "Ei", status: "fehlt" },
];

async function openRecipe(page: Page, lines: Line[]): Promise<void> {
  await register(page, uniqueEmail());
  const present = lines.filter((line) => line.status === "✓ da");
  for (const { name } of present) await addIngredient(page, name);
  await expect(
    page
      .getByRole("group", { name: "Zutaten im Vorrat" })
      .getByRole("listitem"),
  ).toHaveCount(present.length);
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Bratapfel");
  for (const { name, quantity } of lines) {
    await addIngredient(page, name);
    if (quantity) await page.getByLabel(`Menge für ${name}`).fill(quantity);
  }
  await page.getByLabel("Zubereitung").fill("Backen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Bratapfel", level: 1 }),
  ).toBeVisible();
  // The status arrives with the matching result.
  await expect(page.getByText("fehlt", { exact: true }).first()).toBeVisible();
}

function parts(page: Page, line: Line) {
  const row = page
    .getByRole("listitem")
    .filter({ has: page.getByText(line.name, { exact: true }) });
  return {
    row,
    quantity: row.getByText(line.quantity ?? NONE, { exact: true }),
    name: row.getByText(line.name, { exact: true }),
    status: row.getByText(line.status, { exact: true }),
  };
}

async function box(locator: Locator) {
  await expect(locator).toBeVisible();
  return (await locator.boundingBox())!;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Screen readers follow the document order: quantity, name, status. */
async function expectReadingOrder(page: Page, line: Line): Promise<void> {
  await expect(parts(page, line).row).toHaveText(
    new RegExp(
      [line.quantity ?? NONE, line.name, line.status].map(escape).join(".*"),
    ),
  );
}

/** Three columns side by side; quantity and name start at the same edge in every row. */
async function expectColumns(page: Page, lines: Line[]): Promise<void> {
  const quantityEdges: number[] = [];
  const nameEdges: number[] = [];
  for (const line of lines) {
    const { row, quantity, name, status } = parts(page, line);
    const r = await box(row);
    const q = await box(quantity);
    const n = await box(name);
    const s = await box(status);
    quantityEdges.push(q.x);
    nameEdges.push(n.x);
    expect(q.x - r.x, `${line.name}: quantity at the left`).toBeLessThanOrEqual(
      1,
    );
    expect(
      q.x + q.width,
      `${line.name}: quantity left of name`,
    ).toBeLessThanOrEqual(n.x + 0.5);
    expect(
      n.x + n.width,
      `${line.name}: name left of status`,
    ).toBeLessThanOrEqual(s.x + 0.5);
    expect(
      r.x + r.width - (s.x + s.width),
      `${line.name}: status at the right`,
    ).toBeLessThanOrEqual(1);
    // Same first line, however far the other columns wrap.
    expect(
      Math.abs(q.y - n.y),
      `${line.name}: quantity beside name`,
    ).toBeLessThan(8);
    expect(
      Math.abs(s.y - n.y),
      `${line.name}: status beside name`,
    ).toBeLessThan(8);
  }
  for (const edges of [quantityEdges, nameEdges]) {
    expect(
      Math.max(...edges) - Math.min(...edges),
      `column edges ${edges.join(", ")}`,
    ).toBeLessThanOrEqual(1);
  }
}

async function expectNoSideScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow, "horizontal overflow").toBeLessThanOrEqual(0);
}

test.describe("at 360px", () => {
  test.use({ viewport: PHONE });

  test("quantity, name and status stand in columns", async ({ page }) => {
    await openRecipe(page, LINES);
    await expectColumns(page, LINES);
    await expectNoSideScroll(page);
  });

  test("the reading order is quantity, name, status", async ({ page }) => {
    await openRecipe(page, LINES);
    for (const line of LINES) await expectReadingOrder(page, line);
  });
});

test.describe("at 320px", () => {
  test.use({ viewport: SMALL });

  test("long quantities and names wrap within their columns", async ({
    page,
  }) => {
    await openRecipe(page, WIDE_LINES);
    await expectColumns(page, WIDE_LINES);
    await expectNoSideScroll(page);
  });

  test("200 % text size: nothing overlaps or leaves the screen", async ({
    page,
  }) => {
    await openRecipe(page, WIDE_LINES);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await expectNoSideScroll(page);
    for (const line of WIDE_LINES) {
      const { quantity, name, status } = parts(page, line);
      const boxes = [await box(quantity), await box(name), await box(status)];
      for (const [index, a] of boxes.entries()) {
        expect(a.x, `${line.name}: left edge`).toBeGreaterThanOrEqual(0);
        expect(a.x + a.width, `${line.name}: right edge`).toBeLessThanOrEqual(
          SMALL.width,
        );
        for (const b of boxes.slice(index + 1)) {
          const apart =
            a.x + a.width <= b.x + 0.5 ||
            b.x + b.width <= a.x + 0.5 ||
            a.y + a.height <= b.y + 0.5 ||
            b.y + b.height <= a.y + 0.5;
          expect(apart, `${line.name}: no overlap`).toBe(true);
        }
      }
      await expectReadingOrder(page, line);
    }
  });
});
