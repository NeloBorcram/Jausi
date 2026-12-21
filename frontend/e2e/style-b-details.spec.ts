import { expect, test, type Locator, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

/*
 * Style B details (#172): rounded buttons, a red "Konto löschen" and the ingredient list of
 * the recipe page. Contract for the implementation:
 * - Buttons "Abmelden", "Bearbeiten", "Löschen", "+ Rezept anlegen" and "Konto löschen" have a
 *   corner radius of at least 8 px and are at least 44 px high.
 * - "Konto löschen" has the same text and border colour (error red) as "Löschen" on the
 *   recipe page, with AA contrast against its own background.
 * - Recipe page: an ingredient without quantity shows no "–"; the quantity column is fixed (rs2 mockup), so
 *   its name lines up with the names of rows that have a quantity, which stand after the quantity.
 */

/** Registers, adds Reis to the pantry and creates a recipe: Reis without, Ei with quantity. */
async function prepare(page: Page): Promise<string> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(
    page
      .getByRole("group", { name: "Zutaten im Vorrat" })
      .getByRole("listitem"),
  ).toHaveCount(1);
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Eierreis");
  await addIngredient(page, "Reis");
  await addIngredient(page, "Ei");
  await page.getByLabel("Menge für Ei").fill("2 Stück");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Eierreis", level: 1 }),
  ).toBeVisible();
  return new URL(page.url()).pathname;
}

async function expectRoundButton(target: Locator, label: string) {
  await expect(target, label).toBeVisible();
  const radius = await target.evaluate((el) => {
    const s = getComputedStyle(el);
    return [
      s.borderTopLeftRadius,
      s.borderTopRightRadius,
      s.borderBottomRightRadius,
      s.borderBottomLeftRadius,
    ].map((value) => parseFloat(value));
  });
  expect
    .soft(Math.min(...radius), `${label}: corner radius`)
    .toBeGreaterThanOrEqual(8);
  const box = (await target.boundingBox())!;
  expect.soft(box.height, `${label}: height`).toBeGreaterThanOrEqual(44);
}

for (const width of [360, 1280]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("buttons are rounded and at least 44 px high", async ({ page }) => {
      const recipe = await prepare(page);
      await page.goto(recipe);
      await expectRoundButton(
        page.getByRole("button", { name: "Zutaten bearbeiten" }),
        "Bearbeiten",
      );
      await expectRoundButton(
        page.getByRole("button", { name: "Löschen", exact: true }),
        "Löschen",
      );
      await page.goto("/recipes");
      await expectRoundButton(
        page.getByRole("link", { name: "+ Rezept anlegen" }),
        "+ Rezept anlegen",
      );
      // "Abmelden" and "Konto löschen" are rows with an icon tile since the account page
      // redesign; account-page-redesign.spec.ts covers them.
    });

    test("ingredient list: no dash, fixed quantity column", async ({
      page,
    }) => {
      const recipe = await prepare(page);
      await page.goto(recipe);
      const rows = page.locator("ul.ingredients > li");
      await expect(rows).toHaveCount(2);

      const plain = rows.filter({ hasText: "Reis" });
      await expect(plain).not.toContainText("–");
      const withQuantity = rows.filter({
        has: page.getByText("Ei", { exact: true }),
      });
      const order = await withQuantity.evaluate((li) => {
        const text = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        };
        const quantity = [...li.querySelectorAll("*")].find(
          (el) => el.textContent?.trim() === "2 Stück",
        )!;
        const name = text(li.querySelector(".ingredient-name")!);
        const q = text(quantity);
        return {
          quantityRight: q.right,
          nameLeft: name.left,
          sameLine: Math.abs(q.top - name.top) < 4,
        };
      });
      const nameLeft = (row: Locator) =>
        row.evaluate((li) => {
          const range = document.createRange();
          range.selectNodeContents(li.querySelector(".ingredient-name")!);
          return range.getBoundingClientRect().left;
        });
      expect(
        await nameLeft(plain),
        "names line up in the fixed quantity column",
      ).toBeCloseTo(await nameLeft(withQuantity), 0);
      expect(order.sameLine, "quantity on the line of the name").toBe(true);
      expect(
        order.quantityRight,
        "quantity before the name",
      ).toBeLessThanOrEqual(order.nameLeft);
    });
  });
}
