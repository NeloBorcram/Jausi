import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  expectTrashButton,
  register,
  uniqueEmail,
  openEditPage,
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
  await openEditPage(page);
  await expect(page).toHaveURL(/\/recipes\/\d+\/edit$/);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Omelett");
}

/**
 * Redesign "Menge und Einheit" (UX decision): every ingredient is a small card with the name
 * and the remove button (44 px) on top, below it the labelled fields Amount and Unit side by
 * side. Replaces the earlier one-line row (name, input, button).
 */
async function expectCompactRows(page: Page): Promise<void> {
  const group = page.getByRole("group", { name: "Zutaten" });
  await expect(group.getByRole("listitem")).toHaveCount(INGREDIENTS.length);

  for (const name of INGREDIENTS) {
    const amount = page.getByRole("textbox", {
      name: `Menge für ${name}`,
      exact: true,
    });
    const unit = page.getByRole("combobox", {
      name: `Einheit für ${name}`,
      exact: true,
    });
    const button = page.getByRole("button", {
      name: `${name} entfernen`,
      exact: true,
    });
    const row = group
      .getByRole("listitem")
      .filter({ has: button })
      .filter({ has: amount });
    await expect(row).toHaveCount(1);
    const label = row.getByText(name, { exact: true });
    await expect(label).toBeVisible();
    await expect(row).toHaveCSS("list-style-type", "none");
    await expectTrashButton(button);

    const [n, a, u, d, r] = [
      (await label.boundingBox())!,
      (await amount.boundingBox())!,
      (await unit.boundingBox())!,
      (await button.boundingBox())!,
      (await row.boundingBox())!,
    ];
    expect(d.width).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    expect(d.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    // Top: name left, remove button right. Below: amount left of unit, same line.
    expect(d.x, `${name}: button right of the name`).toBeGreaterThanOrEqual(
      n.x + n.width,
    );
    expect(a.y, `${name}: fields below the name`).toBeGreaterThanOrEqual(
      n.y + n.height,
    );
    expect(Math.abs(a.y - u.y), `${name}: same line`).toBeLessThanOrEqual(2);
    expect(u.x, `${name}: unit right of amount`).toBeGreaterThanOrEqual(
      a.x + a.width,
    );
    expect(a.height).toBeGreaterThanOrEqual(48);
    expect(u.height).toBeGreaterThanOrEqual(48);
    // Everything lies inside the small card.
    for (const box of [a, u, d]) {
      expect(box.x).toBeGreaterThanOrEqual(r.x);
      expect(box.x + box.width).toBeLessThanOrEqual(r.x + r.width + 0.5);
    }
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
  test("create page: one small card per ingredient at 360 px", async ({
    page,
  }) => {
    await openCreateFormWithIngredients(page);
    await expectCompactRows(page);
  });

  test("edit page: one small card per ingredient at 360 px", async ({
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
    name: `Menge für ${name}`,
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
