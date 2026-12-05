import { expect, test, type Locator, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Long text and large text must wrap instead of widening the page (issue #101,
// NFR-01, WCAG 1.4.4 and 1.4.10).

const SMALL = { width: 320, height: 640 };
const PHONE = { width: 360, height: 740 };
// 90 and 100 characters (the maximum) without a space.
const LONG_NAME = "Donaudampfschiff".repeat(6).slice(0, 90);
const MAX_NAME = "Kaiserschmarrn".repeat(8).slice(0, 100);
const MAX_QUANTITY = "x".repeat(50);

async function createRecipe(
  page: Page,
  name: string,
  ingredient: string,
  quantity?: string,
): Promise<string> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await addIngredient(page, ingredient);
  if (quantity) await page.getByLabel(`Menge für ${ingredient}`).fill(quantity);
  await page.getByLabel("Zubereitung").fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** Text size 200 %: doubles the root font size of the loaded page. */
async function doubleTextSize(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
}

/** The page is not wider than the screen; soft, so every view gets reported. */
async function expectNoSideScroll(page: Page, view: string): Promise<void> {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect
    .soft(scroll, `${view}: page width at ${client}px screen`)
    .toBeLessThanOrEqual(client);
}

/** Number of lines the text of an element occupies. */
async function lineCount(target: Locator): Promise<number> {
  return target.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const tops = [...range.getClientRects()].map((r) => Math.round(r.top));
    return new Set(tops).size;
  });
}

for (const viewport of [SMALL, PHONE]) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport });

    for (const name of [LONG_NAME, MAX_NAME]) {
      test(`a recipe name of ${name.length} characters wraps in archive and detail`, async ({
        page,
      }) => {
        await register(page, uniqueEmail());
        const path = await createRecipe(page, name, "Reis");

        await page.goto("/recipes");
        const link = page.getByRole("link", { name, exact: true });
        await expect(link).toBeVisible();
        await expectNoSideScroll(page, "archive");
        const badge = page.getByText("1 fehlt", { exact: true });
        const box = (await badge.boundingBox())!;
        expect
          .soft(box.x + box.width, "right edge of the status badge")
          .toBeLessThanOrEqual(viewport.width);

        await page.goto(path);
        await expect(
          page.getByRole("heading", { name, level: 1 }),
        ).toBeVisible();
        await expectNoSideScroll(page, "recipe");
      });
    }

    test("a quantity without spaces wraps in the recipe view", async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      await createRecipe(page, "Reisbrei", "Reis", MAX_QUANTITY);

      const mark = page.getByText("fehlt", { exact: true });
      await expect(mark).toBeVisible();
      await expectNoSideScroll(page, "recipe");
      const box = (await mark.boundingBox())!;
      expect
        .soft(box.x + box.width, "right edge of the missing mark")
        .toBeLessThanOrEqual(viewport.width);
    });

    test("200 % text size: the archive fits and keeps a short name whole", async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      await createRecipe(page, "Pfannkuchen", "Roggenmehl");

      await page.goto("/recipes");
      const link = page.getByRole("link", { name: "Pfannkuchen", exact: true });
      await expect(link).toBeVisible();
      await doubleTextSize(page);
      await expectNoSideScroll(page, "archive");
      expect.soft(await lineCount(link), "lines of 'Pfannkuchen'").toBe(1);
    });

    test("200 % text size: the recipe edit form fits and keeps the ingredient name whole", async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      const path = await createRecipe(page, "Brot", "Roggenmehl", "500 g");

      await page.goto(`${path}/edit`);
      const name = page.getByText("Roggenmehl", { exact: true });
      await expect(name).toBeVisible();
      await doubleTextSize(page);
      await expectNoSideScroll(page, "recipe edit");
      expect.soft(await lineCount(name), "lines of 'Roggenmehl'").toBe(1);
    });
  });
}

test.describe("recipe form at 320px", () => {
  test.use({ viewport: SMALL });

  test("an ingredient name is not broken in the middle of the word", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.goto("/recipes/new");
    await addIngredient(page, "Roggenmehl");
    const name = page.getByText("Roggenmehl", { exact: true });
    await expect(name).toBeVisible();
    expect.soft(await lineCount(name), "new: lines of the name").toBe(1);
    await expectNoSideScroll(page, "recipe create");

    await page.getByLabel("Name", { exact: true }).fill("Brot");
    await page.getByLabel("Zubereitung").fill("Backen.");
    await page.getByRole("button", { name: "Speichern" }).click();
    await page.getByRole("link", { name: "Bearbeiten" }).click();
    await expect(page.getByLabel("Menge für Roggenmehl")).toBeVisible();
    expect.soft(await lineCount(name), "edit: lines of the name").toBe(1);
    await expectNoSideScroll(page, "recipe edit");
  });
});
