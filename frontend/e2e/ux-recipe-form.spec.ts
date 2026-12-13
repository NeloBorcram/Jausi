import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  expectTrashButton,
  register,
  uniqueEmail,
} from "./helpers";

// Compact ingredient rows in the recipe form at phone width: one line per ingredient
// with name, quantity input and a framed trash button.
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
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Omelett", level: 1 }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Zutaten bearbeiten" }).click();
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
    await expectTrashButton(button);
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

// Issue #98: Enter (the "done" key of a phone keyboard) in a quantity field must not save.

/** Counts form submits and the requests that would store a recipe. */
async function watchSaving(page: Page) {
  const writes: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (
      ["POST", "PUT"].includes(request.method()) &&
      pathname.startsWith("/api/recipes")
    )
      writes.push(`${request.method()} ${pathname}`);
  });
  // Implicit submission fires "submit" while the key press is handled.
  await page.evaluate(() => {
    document.documentElement.dataset.submits = "0";
    document.addEventListener(
      "submit",
      () => {
        const data = document.documentElement.dataset;
        data.submits = String(Number(data.submits) + 1);
      },
      true,
    );
  });
  const submits = () =>
    page.evaluate(() => Number(document.documentElement.dataset.submits));
  return { writes, submits };
}

const quantityInput = (page: Page, name: string) =>
  page.getByRole("textbox", {
    name: `Menge für ${name} (optional)`,
    exact: true,
  });

test("create: Enter in a quantity field does not save the recipe", async ({
  page,
}) => {
  await openCreateFormWithIngredients(page);
  await page.getByLabel("Name", { exact: true }).fill("Omelett");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  const saving = await watchSaving(page);

  // First and last row: the form is complete, so a submit would store it.
  for (const name of [INGREDIENTS[0]!, INGREDIENTS.at(-1)!]) {
    const quantity = quantityInput(page, name);
    await quantity.fill("2");
    await quantity.press("Enter");
    expect(await saving.submits(), `submits after Enter at ${name}`).toBe(0);
    await expect(quantity).toHaveValue("2");
  }

  await expect(page).toHaveURL(/\/recipes\/new$/);
  expect(saving.writes).toEqual([]);
});

test("edit: Enter in a quantity field does not save the recipe", async ({
  page,
}) => {
  await openEditFormWithIngredients(page);
  const saving = await watchSaving(page);
  const quantity = quantityInput(page, INGREDIENTS[0]!);

  await quantity.fill("2");
  await quantity.press("Enter");

  expect(await saving.submits()).toBe(0);
  await expect(page).toHaveURL(/\/recipes\/\d+\/edit$/);
  await expect(quantity).toHaveValue("2");
  expect(saving.writes).toEqual([]);
});

test("the save button still saves with the keyboard", async ({ page }) => {
  await openCreateFormWithIngredients(page);
  await page.getByLabel("Name", { exact: true }).fill("Omelett");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await quantityInput(page, INGREDIENTS[0]!).fill("2");

  await page.getByRole("button", { name: "Speichern" }).press("Enter");

  await expect(
    page.getByRole("heading", { name: "Omelett", level: 1 }),
  ).toBeVisible();
});
