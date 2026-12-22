import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  addIngredient,
  expectTrashButton,
  register,
  uniqueEmail,
  offlineBadge,
  createRecipe,
  pantryTick,
  useUp,
} from "./helpers";

// Pantry as a list A to Z with one row and a tick per ingredient, a remove button for used-up
// ones, a filter, and an undo bar after a change (US-02, US-03).
// Removing stays immediate (US-03 AK 2); the undo bar is a live region and closes by itself.

const MIN_TARGET_PX = 44;
const UNDO_MS = 5000;

async function pantryWith(page: Page, names: string[]): Promise<void> {
  await register(page, uniqueEmail());
  for (const name of names) await addIngredient(page, name);
}

/** The same with all ingredients used up: only these rows have a remove button. */
async function usedUpPantry(page: Page, names: string[]): Promise<void> {
  await pantryWith(page, names);
  await useUp(page, names);
}

const pantryGroup = (page: Page) =>
  page.getByRole("group", { name: "Zutaten im Vorrat" });

const rows = (page: Page) => pantryGroup(page).getByRole("listitem");

/** Matches a row by its whole text, so that "Öl" does not also match "Olivenöl". */
const rowText = (name: string) =>
  new RegExp(`^\\s*${name}\\s*(aufgebraucht)?\\s*$`);

const row = (page: Page, name: string) =>
  rows(page).filter({ hasText: rowText(name) });

const letterHeadings = (page: Page) =>
  pantryGroup(page).getByRole("heading", { level: 2 });

const letterList = (page: Page, letter: string) =>
  pantryGroup(page).getByRole("list", { name: letter, exact: true });

const undoBar = (page: Page) =>
  page.getByRole("status").filter({
    hasText: "entfernt",
  });

test("pantry shows rows, a count line and the add field as '+ Zutat hinzufügen'", async ({
  page,
}) => {
  await pantryWith(page, ["Tomate", "Reis", "Butter"]);

  await expect(rows(page)).toHaveText([/Butter/, /Reis/, /Tomate/]);
  await expect(page.getByText("3 Zutaten", { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder(/^Zutat hinzufügen/)).toBeVisible();
  // The old text buttons are gone: the remove control is an icon with an accessible name.
  await expect(
    page.getByRole("button", { name: "Entfernen", exact: true }),
  ).toHaveCount(0);
});

test("each letter has a level 2 heading and a list named by it, with its ingredients", async ({
  page,
}) => {
  await pantryWith(page, ["Tomate", "Reis", "Butter", "Brokkoli"]);

  await expect(letterHeadings(page)).toHaveText(["B", "R", "T"]);
  await expect(pantryGroup(page).getByRole("list")).toHaveCount(3);
  await expect(letterList(page, "B").getByRole("listitem")).toHaveText([
    /Brokkoli/,
    /Butter/,
  ]);
  await expect(letterList(page, "R").getByRole("listitem")).toHaveText([
    /Reis/,
  ]);
  await expect(letterList(page, "T").getByRole("listitem")).toHaveText([
    /Tomate/,
  ]);
});

test("an umlaut is listed under its base letter", async ({ page }) => {
  await pantryWith(page, ["Olivenöl", "Öl"]);

  await expect(letterHeadings(page)).toHaveText(["O"]);
  await expect(letterList(page, "O").getByRole("listitem")).toHaveCount(2);
  await expect(row(page, "Öl")).toHaveCount(1);
});

test("each used-up row has a remove button named after the ingredient with a target of at least 44 px", async ({
  page,
}) => {
  await usedUpPantry(page, ["Butter", "Reis"]);

  for (const name of ["Butter", "Reis"]) {
    const button = row(page, name).getByRole("button", {
      name: `${name} entfernen`,
    });
    await expect(button).toBeVisible();
    await expect(button).toHaveAccessibleName(`${name} entfernen`);
    await expectTrashButton(button);
  }
});

test("removing is immediate without a dialog and shows the undo bar as a live region", async ({
  page,
}) => {
  await usedUpPantry(page, ["Karotte", "Reis"]);

  await page.getByRole("button", { name: "Karotte entfernen" }).click();

  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(rows(page)).toHaveText([/Reis/]);
  const bar = undoBar(page);
  await expect(bar).toContainText("Karotte entfernt");
  await expect(bar.getByRole("button", { name: "Rückgängig" })).toBeVisible();
});

test("undo puts the ingredient back, also after a reload", async ({ page }) => {
  await usedUpPantry(page, ["Karotte", "Reis"]);
  await page.getByRole("button", { name: "Karotte entfernen" }).click();

  await undoBar(page).getByRole("button", { name: "Rückgängig" }).click();

  await expect(rows(page)).toHaveText([/Karotte/, /Reis/]);
  await expect(undoBar(page)).toHaveCount(0);
  await page.reload();
  await expect(rows(page)).toHaveText([/Karotte/, /Reis/]);
});

test("the undo bar disappears after the timeout and the removal stays", async ({
  page,
}) => {
  await page.clock.install();
  await usedUpPantry(page, ["Karotte", "Reis"]);
  await page.getByRole("button", { name: "Karotte entfernen" }).click();
  await expect(undoBar(page)).toBeVisible();

  await page.clock.fastForward(UNDO_MS - 1000);
  await expect(undoBar(page)).toBeVisible();
  await page.clock.fastForward(2000);

  await expect(undoBar(page)).toHaveCount(0);
  await expect(rows(page)).toHaveText([/Reis/]);
});

test("a second removal replaces the undo bar; undo restores only the last one", async ({
  page,
}) => {
  await usedUpPantry(page, ["Karotte", "Reis", "Tomate"]);
  await page.getByRole("button", { name: "Karotte entfernen" }).click();
  await page.getByRole("button", { name: "Tomate entfernen" }).click();

  // Exactly one undo message and one undo button, and they name the second ingredient.
  await expect(undoBar(page)).toHaveCount(1);
  await expect(undoBar(page)).toContainText("Tomate entfernt");
  await expect(undoBar(page)).not.toContainText("Karotte");
  await expect(page.getByRole("button", { name: "Rückgängig" })).toHaveCount(1);
  await undoBar(page).getByRole("button", { name: "Rückgängig" }).click();

  await expect(rows(page)).toHaveText([/Reis/, /Tomate/]);
});

const removeButton = (page: Page, name: string) =>
  page.getByRole("button", { name: `${name} entfernen` });

test("after removing a row the focus moves to the next row's remove button", async ({
  page,
}) => {
  await usedUpPantry(page, ["Butter", "Reis", "Tomate"]);

  await removeButton(page, "Reis").click();

  await expect(removeButton(page, "Tomate")).toBeFocused();
});

test("after removing the last row the focus moves to the previous row's remove button", async ({
  page,
}) => {
  await usedUpPantry(page, ["Butter", "Reis", "Tomate"]);

  await removeButton(page, "Tomate").click();

  await expect(removeButton(page, "Reis")).toBeFocused();
});

test("after removing the only row the focus moves to the ingredient input", async ({
  page,
}) => {
  await usedUpPantry(page, ["Reis"]);

  await removeButton(page, "Reis").click();

  await expect(page.getByRole("combobox", { name: "Zutat" })).toBeFocused();
});

test("after removing the last row of a letter the focus moves into the next letter group", async ({
  page,
}) => {
  await usedUpPantry(page, ["Brokkoli", "Butter", "Reis"]);

  await removeButton(page, "Butter").click();

  await expect(letterHeadings(page)).toHaveText(["B", "R"]);
  await expect(removeButton(page, "Reis")).toBeFocused();
});

test("after removing the only ingredient of the last letter the focus moves to the previous group", async ({
  page,
}) => {
  await usedUpPantry(page, ["Brokkoli", "Butter", "Reis"]);

  await removeButton(page, "Reis").click();

  await expect(letterHeadings(page)).toHaveText(["B"]);
  await expect(removeButton(page, "Butter")).toBeFocused();
});

test("after undo the focus moves to the restored row's remove button", async ({
  page,
}) => {
  await usedUpPantry(page, ["Butter", "Reis", "Tomate"]);
  await removeButton(page, "Reis").click();

  await undoBar(page).getByRole("button", { name: "Rückgängig" }).click();

  await expect(removeButton(page, "Reis")).toBeFocused();
});

test("a live region for the undo message exists before any removal and only its text changes", async ({
  page,
}) => {
  await usedUpPantry(page, ["Karotte", "Reis"]);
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

test("the plus button starts typing in an empty field and adds typed text", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/pantry");
  const input = page.getByRole("combobox", { name: "Zutat" });
  const plus = page.getByRole("button", { name: "Zutat hinzufügen" });
  const color = () =>
    plus.evaluate((el) => getComputedStyle(el).backgroundColor);
  // Soft while there is nothing to confirm, solid once text can be taken over.
  expect(await color()).toBe("rgb(241, 233, 247)");
  await plus.click();
  await expect(input).toBeFocused();
  await page.mouse.move(0, 0); // no hover color
  await input.fill("Tomate");
  expect(await color()).toBe("rgb(107, 76, 154)");
  await page.getByRole("option", { name: "Tomate", exact: true }).waitFor();
  await plus.click();
  await expect(rows(page)).toHaveCount(1);
});

test("'hinzugefügt' shows below the search field, which keeps its height", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/pantry");
    const bar = page.locator(".action-bar");
    const input = page.getByRole("combobox", { name: "Zutat" });
    await expect(input).toBeVisible();
    const before = (await bar.boundingBox())!;
    const name = width === 360 ? "Buttermilch" : "Tomate";
    await input.fill(name);
    await page.getByRole("option", { name, exact: true }).waitFor();
    await input.press("Enter");
    const message = page
      .getByRole("status")
      .filter({ hasText: `${name} hinzugefügt` });
    await expect(message).toBeVisible();
    const after = (await bar.boundingBox())!;
    const text = (await message.boundingBox())!;
    const letter = (await page
      .locator(".pantry-letter")
      .first()
      .boundingBox())!;
    expect(after.height).toBeCloseTo(before.height, 0);
    expect(text.y).toBeGreaterThanOrEqual(after.y + after.height);
    expect(letter.y).toBeGreaterThanOrEqual(text.y + text.height);
  }
});

test("'hinzugefügt' is announced only after the pantry saved the ingredient", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.route("**/api/pantry/*", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 500,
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
  await expect(rows(page)).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: "Tomate hinzugefügt" }),
  ).toHaveCount(0);
});

// Rows span the whole list: tick and name on the left, for used-up ones the remove button at the right edge. While writes are
// blocked (offline, local copy) the rows have no button and the name stays where it was.

// The round tick (30 px) stands left of the name.
const MIN_NAME_INSET_PX = 48;
const MAX_NAME_INSET_PX = 60;
// The 44 px tile sits centred in the 64 px row of the brand design: 10 px from the edge.
const MAX_EDGE_GAP_PX = 12;
const OFFLINE_ITEMS = ["Butter", "Reis", "Tomate"];
// The longest catalog names: two words, hyphenated and a single long word.
const LONG_NAMES = [
  "Getrocknete Tomaten",
  "Nuss-Nougat-Creme",
  "Sonnenblumenkerne",
];

const mainNav = (page: Page) =>
  page.getByRole("navigation", { name: "Hauptnavigation" });

/** Box of the rendered name text itself, independent of the element that wraps it. */
async function nameBox(page: Page, name: string) {
  return row(page, name).evaluate((element, text) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (walker.currentNode.textContent?.trim() !== text) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      const { left, right } = range.getBoundingClientRect();
      return { left, right };
    }
    throw new Error(`no text node ${text}`);
  }, name);
}

/** Distance from the left row edge to the name, in px. */
async function nameInset(page: Page, name: string): Promise<number> {
  const rowBox = (await row(page, name).boundingBox())!;
  return (await nameBox(page, name)).left - rowBox.x;
}

/** The row fills its list, the list fills the pantry, and the row is high enough to hit. */
async function expectFullWidthRow(page: Page, name: string): Promise<void> {
  const rowBox = (await row(page, name).boundingBox())!;
  const listBox = (await pantryGroup(page)
    .getByRole("list")
    .filter({
      has: page.getByRole("listitem").filter({ hasText: rowText(name) }),
    })
    .boundingBox())!;
  const groupBox = (await pantryGroup(page).boundingBox())!;
  expect(Math.abs(listBox.width - rowBox.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(groupBox.width - listBox.width)).toBeLessThanOrEqual(2);
  expect(rowBox.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Name on the left, remove button (at least 44 x 44) at the right edge, no overlap. */
async function expectOnlineRow(page: Page, name: string): Promise<void> {
  await expectFullWidthRow(page, name);
  const rowBox = (await row(page, name).boundingBox())!;
  const button = row(page, name).getByRole("button", {
    name: `${name} entfernen`,
  });
  await expect(button).toBeVisible();
  const buttonBox = (await button.boundingBox())!;
  expect(buttonBox.width).toBeGreaterThanOrEqual(MIN_TARGET_PX);
  expect(buttonBox.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
  const edgeGap = rowBox.x + rowBox.width - (buttonBox.x + buttonBox.width);
  expect(Math.abs(edgeGap)).toBeLessThanOrEqual(MAX_EDGE_GAP_PX);
  const inset = await nameInset(page, name);
  expect(inset).toBeGreaterThanOrEqual(MIN_NAME_INSET_PX);
  expect(inset).toBeLessThanOrEqual(MAX_NAME_INSET_PX);
  expect((await nameBox(page, name)).right).toBeLessThanOrEqual(buttonBox.x);
}

/** Switches to the local copy: visit another page and come back, once online and once offline. */
async function goOffline(
  page: Page,
  context: BrowserContext,
  count: number,
): Promise<void> {
  await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
  await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
  await expect(rows(page)).toHaveCount(count);

  await context.setOffline(true);
  await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
  await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
  await expect(offlineBadge(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(count);
}

test.describe("rows at 360 x 800", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("online, each row is full width with the name left and the remove button right", async ({
    page,
  }) => {
    await usedUpPantry(page, OFFLINE_ITEMS);

    await expect(rows(page)).toHaveCount(OFFLINE_ITEMS.length);
    for (const name of OFFLINE_ITEMS) await expectOnlineRow(page, name);
    await expectNoHorizontalScroll(page);
  });

  test("offline with the local copy, rows have no button and the name keeps its place", async ({
    page,
    context,
  }) => {
    await pantryWith(page, OFFLINE_ITEMS);
    await expect(rows(page)).toHaveCount(OFFLINE_ITEMS.length);
    const onlineInsets = new Map<string, number>();
    for (const name of OFFLINE_ITEMS) {
      onlineInsets.set(name, await nameInset(page, name));
    }

    await goOffline(page, context, OFFLINE_ITEMS.length);

    await expect(letterHeadings(page)).toHaveText(["B", "R", "T"]);
    for (const name of OFFLINE_ITEMS) {
      await expect(row(page, name).getByRole("button")).toHaveCount(0);
      await expectFullWidthRow(page, name);
      const inset = await nameInset(page, name);
      expect(inset).toBeGreaterThanOrEqual(MIN_NAME_INSET_PX);
      expect(Math.abs(inset - onlineInsets.get(name)!)).toBeLessThanOrEqual(1);
    }
    await expectNoHorizontalScroll(page);
  });

  test("long names cause no horizontal scrolling, online and offline", async ({
    page,
    context,
  }) => {
    await usedUpPantry(page, LONG_NAMES);

    await expect(rows(page)).toHaveCount(LONG_NAMES.length);
    for (const name of LONG_NAMES) await expectOnlineRow(page, name);
    await expectNoHorizontalScroll(page);

    await goOffline(page, context, LONG_NAMES.length);
    for (const name of LONG_NAMES) await expectFullWidthRow(page, name);
    await expectNoHorizontalScroll(page);
  });
});

// Below 1024 px the main navigation is fixed at the bottom. In a list longer than the screen the
// sticky undo bar must stay fully above it, otherwise a tap on "Rückgängig" hits the navigation.

const LONG_LIST = [
  "Tomate",
  "Erdäpfel",
  "Zwiebel",
  "Knoblauch",
  "Karotte",
  "Paprika",
  "Gurke",
  "Zucchini",
  "Melanzani",
  "Kürbis",
  "Brokkoli",
  "Karfiol",
  "Spinat",
  "Mangold",
  "Lauch",
  "Sellerie",
  "Fenchel",
  "Spargel",
];

for (const viewport of [
  { width: 360, height: 780 },
  { width: 320, height: 640 },
  { width: 640, height: 400 },
]) {
  test.describe(`undo bar at ${viewport.width} x ${viewport.height}`, () => {
    test.use({ viewport });

    test("in a long list the bar is above the navigation and a click on Rückgängig restores", async ({
      page,
    }) => {
      await usedUpPantry(page, LONG_LIST);
      await expect(rows(page)).toHaveCount(LONG_LIST.length);
      // Brokkoli is the first row of the sorted list, so the end of the list stays off screen.
      await removeButton(page, "Brokkoli").click();
      await expect(rows(page)).toHaveCount(LONG_LIST.length - 1);
      const undo = undoBar(page).getByRole("button", { name: "Rückgängig" });
      await expect(undo).toBeVisible();

      const barBox = (await undoBar(page).boundingBox())!;
      const navBox = (await mainNav(page).boundingBox())!;
      expect
        .soft(barBox.y + barBox.height, "bar bottom <= navigation top")
        .toBeLessThanOrEqual(navBox.y);

      // A raw click at the button's centre hits whatever is on top there, as a finger would.
      // locator.click() would instead scroll or wait until nothing covers the button.
      const box = (await undo.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

      await expect(page).not.toHaveURL(/\/recipes/);
      await expect(row(page, "Brokkoli")).toHaveCount(1);
      await expect(rows(page)).toHaveCount(LONG_LIST.length);
    });
  });
}

test("'ist schon im Vorrat' disappears after removing an ingredient", async ({
  page,
}) => {
  await pantryWith(page, ["Reis", "Tomate"]);
  await useUp(page, ["Tomate"]);
  await addIngredient(page, "Reis");
  const refused = page.getByText("Reis ist schon im Vorrat");
  await expect(refused).toBeVisible();

  await removeButton(page, "Tomate").click();

  await expect(rows(page)).toHaveText([/Reis/]);
  await expect(refused).toHaveCount(0);
});

// WCAG 2.4.11 (focus not obscured): a button focused with Tab must never lie entirely behind the
// fixed bottom navigation or the sticky undo bar.

/** True if no sampled point of the focused element is on top, i.e. it is entirely hidden. */
async function focusedIsHidden(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const element = document.activeElement!;
    const { left, top, width, height } = element.getBoundingClientRect();
    const steps = [0.05, 0.25, 0.5, 0.75, 0.95];
    return !steps.some((x) =>
      steps.some(
        (y) =>
          document.elementFromPoint(left + width * x, top + height * y) ===
          element,
      ),
    );
  });
}

/** Presses Tab once per name and returns the names whose focused tick is hidden. */
async function hiddenWhileTabbing(
  page: Page,
  names: string[],
): Promise<string[]> {
  const hidden: string[] = [];
  for (const name of names) {
    await page.keyboard.press("Tab");
    await expect(pantryTick(page, name)).toBeFocused();
    if (await focusedIsHidden(page)) hidden.push(name);
  }
  return hidden;
}

test.describe("keyboard focus at 360 x 780", () => {
  test.use({ viewport: { width: 360, height: 780 } });
  const sorted = [...LONG_LIST].sort((a, b) => a.localeCompare(b, "de"));

  test("tabbing through a long list never hides the focused tick behind the navigation", async ({
    page,
  }) => {
    await pantryWith(page, LONG_LIST);
    await expect(rows(page)).toHaveCount(LONG_LIST.length);
    await page.evaluate(() => window.scrollTo(0, 0));
    await pantryTick(page, sorted[0]!).focus();

    expect(await hiddenWhileTabbing(page, sorted.slice(1))).toEqual([]);
  });

  test("tabbing with the undo bar visible never hides the focused tick", async ({
    page,
  }) => {
    await page.clock.install();
    await pantryWith(page, LONG_LIST);
    await useUp(page, [sorted[0]!]);
    await expect(rows(page)).toHaveCount(LONG_LIST.length);
    // Removing the first row moves the focus to the next one, at the top of the list.
    await removeButton(page, sorted[0]!).click();
    await expect(pantryTick(page, sorted[1]!)).toBeFocused();
    // Stop the clock so that the bar cannot time out while tabbing.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    await expect(undoBar(page)).toBeVisible();

    const hidden = await hiddenWhileTabbing(page, sorted.slice(2));

    await expect(undoBar(page)).toBeVisible();
    expect(hidden).toEqual([]);
  });
});

// US-03 AK 3: one list to tick off; "Fehlt" works as a shopping list.

const filterPill = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Vorrat filtern" })
    .getByRole("button", { name });

test("ticking off keeps the row, marks it as used up and lowers the count, also after a reload", async ({
  page,
}) => {
  await pantryWith(page, ["Karotte", "Reis"]);

  await pantryTick(page, "Karotte").click();

  await expect(pantryTick(page, "Karotte")).not.toBeChecked();
  await expect(pantryTick(page, "Karotte")).toBeFocused();
  await expect(rows(page)).toHaveText([/Karotte\s*aufgebraucht/, /Reis/]);
  await expect(page.getByText("1 Zutat", { exact: true })).toBeVisible();
  await expect(removeButton(page, "Reis")).toHaveCount(0);
  await page.reload();
  await expect(pantryTick(page, "Karotte")).not.toBeChecked();
  await expect(pantryTick(page, "Reis")).toBeChecked();
});

test("the filter 'Fehlt' is a shopping list: ticking on moves the focus on and can be undone", async ({
  page,
}) => {
  await pantryWith(page, ["Butter", "Karotte", "Reis"]);
  await useUp(page, ["Butter", "Karotte"]);

  await filterPill(page, "Fehlt 2").click();
  await expect(rows(page)).toHaveText([/Butter/, /Karotte/]);
  await pantryTick(page, "Butter").click();

  await expect(rows(page)).toHaveText([/Karotte/]);
  await expect(pantryTick(page, "Karotte")).toBeFocused();
  await expect(filterPill(page, "Da 2")).toBeVisible();
  const back = page
    .getByRole("status")
    .filter({ hasText: "Butter ist wieder da" });
  await back.getByRole("button", { name: "Rückgängig" }).click();
  await expect(rows(page)).toHaveText([/Butter/, /Karotte/]);

  await pantryTick(page, "Butter").click();
  await pantryTick(page, "Karotte").click();
  await expect(
    page.getByRole("status").filter({ hasText: "Hier fehlt nichts" }),
  ).toBeVisible();
});

test("empty states lead on: first ingredient, what is missing, first recipe", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.getByRole("button", { name: "Los geht’s" }).click();
  await expect(page.getByRole("combobox", { name: "Zutat" })).toBeFocused();

  await addIngredient(page, "Reis");
  await useUp(page, ["Reis"]);
  await filterPill(page, "Da 0").click();
  await page.getByRole("button", { name: "Was fehlt?" }).click();
  await expect(rows(page)).toHaveText([/Reis/]);

  await page.goto("/recipes");
  await page.getByRole("link", { name: "Erstes Rezept schreiben" }).click();
  await expect(page).toHaveURL(/\/recipes\/new$/);
});

test("typing a used-up ingredient ticks it again instead of refusing it", async ({
  page,
}) => {
  await pantryWith(page, ["Karotte"]);
  await useUp(page, ["Karotte"]);

  await addIngredient(page, "Karotte");

  await expect(pantryTick(page, "Karotte")).toBeChecked();
  await expect(rows(page)).toHaveCount(1);
});

test("a used-up ingredient counts as missing in the recipe, until it is ticked again", async ({
  page,
}) => {
  await pantryWith(page, ["Reis"]);
  await createRecipe(page, "Reisgericht", ["Reis"]);
  const card = page.getByRole("listitem").filter({ hasText: "Reisgericht" });
  for (const [there, text] of [
    [false, "1 fehlt"],
    [true, "alles da"],
  ] as const) {
    await page.goto("/pantry");
    await pantryTick(page, "Reis").click();
    await expect(pantryTick(page, "Reis")).toBeChecked({ checked: there });
    await page.goto("/recipes");
    await expect(card).toContainText(text);
  }
});

test("the shopping list is readable offline, without ticks to tap", async ({
  page,
  context,
}) => {
  await pantryWith(page, ["Karotte", "Reis"]);
  await useUp(page, ["Karotte"]);
  await goOffline(page, context, 2);

  await filterPill(page, "Fehlt 1").click();

  await expect(rows(page)).toHaveText([/Karotte\s*aufgebraucht/]);
  await expect(rows(page).getByRole("checkbox")).toHaveCount(0);
  await expect(rows(page).getByRole("button")).toHaveCount(0);
});
