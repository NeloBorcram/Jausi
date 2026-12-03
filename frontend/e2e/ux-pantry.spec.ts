import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Pantry as chips with a remove button each, and an undo bar after removing (US-02, US-03).
// Removing stays immediate (US-03 AK 2); the undo bar is a live region and closes by itself.

const MIN_TARGET_PX = 44;
const UNDO_MS = 5000;

async function pantryWith(page: Page, names: string[]): Promise<void> {
  await register(page, uniqueEmail());
  for (const name of names) await addIngredient(page, name);
}

const chips = (page: Page) =>
  page.getByRole("list", { name: "Zutaten im Vorrat" }).getByRole("listitem");

const undoBar = (page: Page) =>
  page.getByRole("status").filter({
    hasText: "entfernt",
  });

test("pantry shows chips, a count line and the add field as '+ Zutat hinzufügen'", async ({
  page,
}) => {
  await pantryWith(page, ["Tomate", "Reis", "Butter"]);

  await expect(chips(page)).toHaveText([/Butter/, /Reis/, /Tomate/]);
  await expect(page.getByText("3 Zutaten", { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder(/^\+ Zutat hinzufügen/)).toBeVisible();
  // The old text buttons are gone: the remove control is an icon with an accessible name.
  await expect(
    page.getByRole("button", { name: "Entfernen", exact: true }),
  ).toHaveCount(0);
});

test("each chip has a remove button named after the ingredient with a target of at least 44 px", async ({
  page,
}) => {
  await pantryWith(page, ["Butter", "Reis"]);

  for (const name of ["Butter", "Reis"]) {
    const button = chips(page)
      .filter({ hasText: name })
      .getByRole("button", { name: `${name} entfernen` });
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
  }
});

test("removing is immediate without a dialog and shows the undo bar as a live region", async ({
  page,
}) => {
  await pantryWith(page, ["Karotte", "Reis"]);

  await page.getByRole("button", { name: "Karotte entfernen" }).click();

  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(chips(page)).toHaveText([/Reis/]);
  await expect(page.getByText("1 Zutat", { exact: true })).toBeVisible();
  const bar = undoBar(page);
  await expect(bar).toContainText("Karotte entfernt");
  await expect(bar.getByRole("button", { name: "Rückgängig" })).toBeVisible();
});

test("undo puts the ingredient back, also after a reload", async ({ page }) => {
  await pantryWith(page, ["Karotte", "Reis"]);
  await page.getByRole("button", { name: "Karotte entfernen" }).click();

  await undoBar(page).getByRole("button", { name: "Rückgängig" }).click();

  await expect(chips(page)).toHaveText([/Karotte/, /Reis/]);
  await expect(undoBar(page)).toHaveCount(0);
  await page.reload();
  await expect(chips(page)).toHaveText([/Karotte/, /Reis/]);
});

test("the undo bar disappears after the timeout and the removal stays", async ({
  page,
}) => {
  await page.clock.install();
  await pantryWith(page, ["Karotte", "Reis"]);
  await page.getByRole("button", { name: "Karotte entfernen" }).click();
  await expect(undoBar(page)).toBeVisible();

  await page.clock.fastForward(UNDO_MS - 1000);
  await expect(undoBar(page)).toBeVisible();
  await page.clock.fastForward(2000);

  await expect(undoBar(page)).toHaveCount(0);
  await expect(chips(page)).toHaveText([/Reis/]);
});

test("a second removal replaces the undo bar; undo restores only the last one", async ({
  page,
}) => {
  await pantryWith(page, ["Karotte", "Reis", "Tomate"]);
  await page.getByRole("button", { name: "Karotte entfernen" }).click();
  await page.getByRole("button", { name: "Tomate entfernen" }).click();

  // Exactly one undo message and one undo button, and they name the second ingredient.
  await expect(undoBar(page)).toHaveCount(1);
  await expect(undoBar(page)).toContainText("Tomate entfernt");
  await expect(undoBar(page)).not.toContainText("Karotte");
  await expect(page.getByRole("button", { name: "Rückgängig" })).toHaveCount(1);
  await undoBar(page).getByRole("button", { name: "Rückgängig" }).click();

  await expect(chips(page)).toHaveText([/Reis/, /Tomate/]);
});

const removeButton = (page: Page, name: string) =>
  page.getByRole("button", { name: `${name} entfernen` });

test("after removing a chip the focus moves to the next chip's remove button", async ({
  page,
}) => {
  await pantryWith(page, ["Butter", "Reis", "Tomate"]);

  await removeButton(page, "Reis").click();

  await expect(removeButton(page, "Tomate")).toBeFocused();
});

test("after removing the last chip the focus moves to the previous chip's remove button", async ({
  page,
}) => {
  await pantryWith(page, ["Butter", "Reis", "Tomate"]);

  await removeButton(page, "Tomate").click();

  await expect(removeButton(page, "Reis")).toBeFocused();
});

test("after removing the only chip the focus moves to the ingredient input", async ({
  page,
}) => {
  await pantryWith(page, ["Reis"]);

  await removeButton(page, "Reis").click();

  await expect(page.getByRole("combobox", { name: "Zutat" })).toBeFocused();
});

test("after undo the focus moves to the restored chip's remove button", async ({
  page,
}) => {
  await pantryWith(page, ["Butter", "Reis", "Tomate"]);
  await removeButton(page, "Reis").click();

  await undoBar(page).getByRole("button", { name: "Rückgängig" }).click();

  await expect(removeButton(page, "Reis")).toBeFocused();
});

test("a live region for the undo message exists before any removal and only its text changes", async ({
  page,
}) => {
  await pantryWith(page, ["Karotte", "Reis"]);
  const regions = page.locator('[role="status"]');
  await expect(regions.filter({ hasText: "entfernt" })).toHaveCount(0);
  // Mark every live region present before the removal; a region inserted later carries no mark.
  const marked = await regions.evaluateAll((els) => {
    els.forEach((el) => el.setAttribute("data-before-removal", ""));
    return els.length;
  });
  expect(marked).toBeGreaterThanOrEqual(1);

  await removeButton(page, "Karotte").click();

  await expect(
    page
      .locator('[role="status"][data-before-removal]')
      .filter({ hasText: "Karotte entfernt" }),
  ).toHaveCount(1);
});

test("'hinzugefügt' is announced only after the pantry saved the ingredient", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.route("**/api/pantry/*", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 503,
          contentType: "application/json",
          body: "{}",
        })
      : route.continue(),
  );
  const input = page.getByRole("combobox", { name: "Zutat" });

  await input.fill("Tomate");
  await page.getByRole("option", { name: "Tomate", exact: true }).waitFor();
  await input.press("Enter");

  await expect(page.getByRole("alert")).toBeVisible();
  await expect(chips(page)).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: "Tomate hinzugefügt" }),
  ).toHaveCount(0);
});

// While writes are blocked (offline, local copy) the chips have no remove button.
// Without it the name sits in the middle of the chip, with equal space on both sides.

const MIN_SIDE_GAP_PX = 12;
const OFFLINE_ITEMS = ["Butter", "Reis", "Tomate"];

const mainNav = (page: Page) =>
  page.getByRole("navigation", { name: "Hauptnavigation" });

/** Left and right space between the chip border and its text, in px. */
async function sideGaps(
  page: Page,
  name: string,
): Promise<{ left: number; right: number }> {
  const chip = chips(page).filter({ hasText: name });
  const chipBox = (await chip.boundingBox())!;
  const textBox = (await chip
    .locator("span")
    .filter({ hasText: name })
    .boundingBox())!;
  return {
    left: textBox.x - chipBox.x,
    right: chipBox.x + chipBox.width - (textBox.x + textBox.width),
  };
}

test.describe("chips at 360 x 800", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("online, each chip still has its remove button", async ({ page }) => {
    await pantryWith(page, OFFLINE_ITEMS);

    await expect(chips(page)).toHaveCount(OFFLINE_ITEMS.length);
    for (const name of OFFLINE_ITEMS) {
      await expect(
        chips(page)
          .filter({ hasText: name })
          .getByRole("button", { name: `${name} entfernen` }),
      ).toBeVisible();
    }
  });

  test("offline with the local copy, chips have no remove button and their text is centred", async ({
    page,
    context,
  }) => {
    await pantryWith(page, OFFLINE_ITEMS);
    await expect(chips(page)).toHaveCount(OFFLINE_ITEMS.length);
    // Visit another page and come back so the local copy exists for both.
    await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
    await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
    await expect(chips(page)).toHaveCount(OFFLINE_ITEMS.length);

    await context.setOffline(true);
    await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
    await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
    await expect(page.getByText(/^Offline – Stand vom/)).toBeVisible();
    await expect(chips(page)).toHaveCount(OFFLINE_ITEMS.length);

    for (const name of OFFLINE_ITEMS) {
      const chip = chips(page).filter({ hasText: name });
      await expect(chip.getByRole("button")).toHaveCount(0);

      const { left, right } = await sideGaps(page, name);
      expect(
        Math.abs(left - right),
        `${name}: left gap ${left}px, right gap ${right}px`,
      ).toBeLessThanOrEqual(1);
      expect(left).toBeGreaterThanOrEqual(MIN_SIDE_GAP_PX);
      expect(right).toBeGreaterThanOrEqual(MIN_SIDE_GAP_PX);
    }
  });
});
