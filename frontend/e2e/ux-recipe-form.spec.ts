import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Compact ingredient rows in the recipe form at phone width: one line per ingredient
// with name, quantity input and a small remove button.
const MIN_TARGET_PX = 44;
const INGREDIENTS = ["Ei", "Butter", "Tomate"];

test.use({ viewport: { width: 360, height: 800 } });

async function openCreateFormWithIngredients(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
  for (const name of INGREDIENTS) {
    await addIngredient(page, name);
    await expect(
      page.getByRole("button", { name: `${name} entfernen`, exact: true }),
    ).toBeVisible();
  }
}

async function openEditFormWithIngredients(page: Page): Promise<void> {
  await openCreateFormWithIngredients(page);
  await page.getByLabel("Name", { exact: true }).fill("Omelett");
  await page.getByLabel("Zubereitung").fill("Alles in die Pfanne.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Omelett", level: 1 }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Bearbeiten" }).click();
  await expect(page).toHaveURL(/\/recipes\/\d+\/edit$/);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Omelett");
}

async function expectCompactRows(page: Page): Promise<void> {
  const group = page.getByRole("group", { name: "Zutaten" });
  await expect(group.getByRole("listitem")).toHaveCount(INGREDIENTS.length);

  for (const name of INGREDIENTS) {
    const input = page.getByRole("textbox", {
      name: `Menge für ${name} (optional)`,
      exact: true,
    });
    const button = page.getByRole("button", {
      name: `${name} entfernen`,
      exact: true,
    });
    const row = group
      .getByRole("listitem")
      .filter({ has: button })
      .filter({ has: input });
    await expect(row).toHaveCount(1);
    const label = row.getByText(name, { exact: true });
    await expect(label).toBeVisible();

    await expect(input).toHaveAttribute("placeholder", "Menge");
    await expect(button).toHaveText("×");
    await expect(row).toHaveCSS("list-style-type", "none");

    const nameBox = (await label.boundingBox())!;
    const inputBox = (await input.boundingBox())!;
    const buttonBox = (await button.boundingBox())!;

    expect(buttonBox.width, `${name}: button width`).toBeGreaterThanOrEqual(
      MIN_TARGET_PX,
    );
    expect(buttonBox.height, `${name}: button height`).toBeGreaterThanOrEqual(
      MIN_TARGET_PX,
    );

    // One line: every pair of boxes overlaps vertically.
    const overlaps = (
      a: { y: number; height: number },
      b: { y: number; height: number },
    ) => a.y < b.y + b.height && b.y < a.y + a.height;
    expect(overlaps(nameBox, inputBox), `${name}: name and input`).toBe(true);
    expect(overlaps(inputBox, buttonBox), `${name}: input and button`).toBe(
      true,
    );
    expect(overlaps(nameBox, buttonBox), `${name}: name and button`).toBe(true);

    // Order from left to right: name, input, button.
    expect(
      inputBox.x,
      `${name}: input right of the name`,
    ).toBeGreaterThanOrEqual(nameBox.x + nameBox.width);
    expect(
      buttonBox.x,
      `${name}: button right of the input`,
    ).toBeGreaterThanOrEqual(inputBox.x + inputBox.width);
  }

  const scroll = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scroll.scrollWidth, "no horizontal scroll").toBeLessThanOrEqual(
    scroll.clientWidth,
  );
}

async function expectSearchPlaceholder(page: Page): Promise<void> {
  await expect(
    page.getByRole("combobox", { name: "Zutat", exact: true }),
  ).toHaveAttribute("placeholder", "+ Zutat suchen …");
}

test.describe("compact ingredient rows in the recipe form", () => {
  test("create page: one compact row per ingredient at 360 px", async ({
    page,
  }) => {
    await openCreateFormWithIngredients(page);
    await expectCompactRows(page);
  });

  test("edit page: one compact row per ingredient at 360 px", async ({
    page,
  }) => {
    await openEditFormWithIngredients(page);
    await expectCompactRows(page);
  });

  test("create page: the ingredient search shows its placeholder", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.goto("/recipes/new");
    await expectSearchPlaceholder(page);
  });

  test("edit page: the ingredient search shows its placeholder", async ({
    page,
  }) => {
    await openEditFormWithIngredients(page);
    await expectSearchPlaceholder(page);
  });
});
