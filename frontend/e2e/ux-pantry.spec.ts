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
  xsrf,
} from "./helpers";

// Pantry as a list A to Z with one row and a tick per ingredient, a remove button for used-up
// ones, a filter, and an undo bar after a change (US-02, US-03).
// Removing stays immediate (US-03 AK 2); the undo bar is a live region and closes by itself.

const MIN_TARGET_PX = 44;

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

test("the pantry counts its ingredients and lists them under level 2 letter headings, umlauts at the base letter", async ({
  page,
}) => {
  await pantryWith(page, ["Tomate", "Olivenöl", "Butter", "Öl", "Brokkoli"]);

  await expect(page.getByText("5 Zutaten", { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder(/^Zutat hinzufügen/)).toBeVisible();
  await expect(letterHeadings(page)).toHaveText(["B", "O", "T"]);
  await expect(pantryGroup(page).getByRole("list")).toHaveCount(3);
  await expect(letterList(page, "B").getByRole("listitem")).toHaveText([
    /Brokkoli/,
    /Butter/,
  ]);
  await expect(letterList(page, "O").getByRole("listitem")).toHaveCount(2);
  await expect(row(page, "Öl")).toHaveCount(1);
  await expect(letterList(page, "T").getByRole("listitem")).toHaveText([
    /Tomate/,
  ]);
});

const removeButton = (page: Page, name: string) =>
  page.getByRole("button", { name: `${name} entfernen` });

test("removing is immediate and announced in an existing live region; undo restores row and focus, also after a reload", async ({
  page,
}) => {
  await usedUpPantry(page, ["Butter", "Reis", "Tomate"]);
  const regions = page.locator('[role="status"]');
  await expect(regions.filter({ hasText: "entfernt" })).toHaveCount(0);
  // Mark every live region present before the removal; a region inserted later carries no mark.
  const marked = await regions.evaluateAll((els) => {
    els.forEach((el) => el.setAttribute("data-before-removal", ""));
    return els.length;
  });
  expect(marked).toBeGreaterThanOrEqual(1);

  await removeButton(page, "Reis").click();

  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(rows(page)).toHaveText([/Butter/, /Tomate/]);
  await expect(
    page
      .locator('[role="status"][data-before-removal]')
      .filter({ hasText: "Reis entfernt" }),
  ).toHaveCount(1);

  await undoBar(page).getByRole("button", { name: "Rückgängig" }).click();

  await expect(rows(page)).toHaveText([/Butter/, /Reis/, /Tomate/]);
  await expect(removeButton(page, "Reis")).toBeFocused();
  await expect(undoBar(page)).toHaveCount(0);
  await page.reload();
  await expect(rows(page)).toHaveText([/Butter/, /Reis/, /Tomate/]);
});

test("removing by keyboard keeps the focus: next row, else the previous, across letters, at last the input", async ({
  page,
}) => {
  await usedUpPantry(page, ["Brokkoli", "Butter", "Reis", "Tomate"]);

  // The last row of its letter: on to the next letter group.
  await removeButton(page, "Butter").press("Enter");
  await expect(letterHeadings(page)).toHaveText(["B", "R", "T"]);
  await expect(removeButton(page, "Reis")).toBeFocused();

  // The last row of all: back to the previous group.
  await removeButton(page, "Tomate").press("Enter");
  await expect(letterHeadings(page)).toHaveText(["B", "R"]);
  await expect(removeButton(page, "Reis")).toBeFocused();

  // The first row: on to the next one.
  await removeButton(page, "Brokkoli").press("Enter");
  await expect(letterHeadings(page)).toHaveText(["R"]);
  await expect(removeButton(page, "Reis")).toBeFocused();

  // The only row.
  await removeButton(page, "Reis").press("Enter");
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Zutat" })).toBeFocused();
});

test("typing directly and typed plus adds the text; 'hinzugefügt' shows below the search field, which keeps its height", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await register(page, uniqueEmail());
  const bar = page.locator(".action-bar");
  const input = page.getByRole("combobox", { name: "Zutat" });
  const plus = page.getByRole("button", { name: "Zutat hinzufügen" });
  await input.click();
  await expect(input).toBeFocused();
  const before = (await bar.boundingBox())!;

  await input.fill("Buttermilch");
  await page
    .getByRole("option", { name: "Buttermilch", exact: true })
    .waitFor();
  await plus.click();

  await expect(rows(page)).toHaveText([/Buttermilch/]);
  const message = page
    .getByRole("status")
    .filter({ hasText: "Buttermilch hinzugefügt" });
  await expect(message).toBeVisible();
  const after = (await bar.boundingBox())!;
  const text = (await message.boundingBox())!;
  const letter = (await page.locator(".pantry-letter").first().boundingBox())!;
  expect(after.height).toBeCloseTo(before.height, 0);
  expect(text.y).toBeGreaterThanOrEqual(after.y + after.height);
  expect(letter.y).toBeGreaterThanOrEqual(text.y + text.height);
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

const filterPill = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Vorrat filtern" })
    .getByRole("button", { name });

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

test("rows fill the list without side scroll: used-up ones with a remove button, offline read-only at the same place", async ({
  page,
  context,
}) => {
  const all = ["Reis", ...LONG_NAMES];
  await pantryWith(page, all);
  await useUp(page, LONG_NAMES);

  await expect(rows(page)).toHaveCount(all.length);
  for (const name of LONG_NAMES) {
    await expectOnlineRow(page, name);
    await expectTrashButton(removeButton(page, name));
  }
  await expectFullWidthRow(page, "Reis");
  await expectNoHorizontalScroll(page);
  const onlineInsets = new Map<string, number>();
  for (const name of all) onlineInsets.set(name, await nameInset(page, name));

  await goOffline(page, context, all.length);

  await expect(letterHeadings(page)).toHaveText(["G", "N", "R", "S"]);
  for (const name of all) {
    await expect(row(page, name).getByRole("button")).toHaveCount(0);
    await expectFullWidthRow(page, name);
    const inset = await nameInset(page, name);
    expect(inset).toBeGreaterThanOrEqual(MIN_NAME_INSET_PX);
    expect(Math.abs(inset - onlineInsets.get(name)!)).toBeLessThanOrEqual(1);
  }
  await expectNoHorizontalScroll(page);

  // The shopping list stays readable, without ticks to tap (US-03 AK 3).
  await filterPill(page, "Fehlt 3").click();
  await expect(rows(page)).toHaveText(
    LONG_NAMES.map((name) => new RegExp(`${name}\\s*aufgebraucht`)),
  );
  await expect(rows(page).getByRole("checkbox")).toHaveCount(0);
  await expect(rows(page).getByRole("button")).toHaveCount(0);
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

/** A pantry longer than the screen, filled through the API to save time. */
async function longPantry(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  const catalog = (await (
    await page.request.get("/api/ingredients")
  ).json()) as { id: number; name: string }[];
  for (const name of LONG_LIST) {
    const { id } = catalog.find((i) => i.name === name)!;
    const put = await page.request.put(`/api/pantry/${id}`, {
      headers: await xsrf(page),
    });
    expect(put.ok(), `add ${name}`).toBe(true);
  }
  await page.reload();
  await expect(rows(page)).toHaveCount(LONG_LIST.length);
}

test("in a long list at 320 x 640 the undo bar is above the navigation and a click on Rückgängig restores", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await longPantry(page);
  // Brokkoli is the first row of the sorted list, so the end of the list stays off screen.
  await useUp(page, ["Brokkoli"]);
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

test("'ist schon im Vorrat' goes after a removal; typing a used-up ingredient ticks it again instead of refusing it", async ({
  page,
}) => {
  await pantryWith(page, ["Karotte", "Reis", "Tomate"]);
  await useUp(page, ["Karotte", "Tomate"]);
  await addIngredient(page, "Reis");
  const refused = page.getByText("Reis ist schon im Vorrat");
  await expect(refused).toBeVisible();

  await removeButton(page, "Tomate").click();

  await expect(rows(page)).toHaveText([/Karotte/, /Reis/]);
  await expect(refused).toHaveCount(0);

  await addIngredient(page, "Karotte");
  await expect(pantryTick(page, "Karotte")).toBeChecked();
  await expect(rows(page)).toHaveCount(2);
});

// WCAG 2.4.11 (focus not obscured): a button focused with Tab must never lie entirely behind the
// fixed bottom navigation or the sticky undo bar.

/** True if no sampled point hits the focused element or any of its visible descendants. */
async function focusedIsHidden(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const element = document.activeElement!;
    const { left, top, width, height } = element.getBoundingClientRect();
    const steps = [0.05, 0.25, 0.5, 0.75, 0.95];
    return !steps.some((x) =>
      steps.some((y) =>
        element.contains(
          document.elementFromPoint(left + width * x, top + height * y),
        ),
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

test("tabbing through a long list never hides the focused tick, without and with the undo bar", async ({
  page,
}) => {
  const sorted = [...LONG_LIST].sort((a, b) => a.localeCompare(b, "de"));
  await page.setViewportSize({ width: 360, height: 780 });
  await page.clock.install();
  await longPantry(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await pantryTick(page, sorted[0]!).focus();
  expect(await hiddenWhileTabbing(page, sorted.slice(1))).toEqual([]);

  await useUp(page, [sorted[0]!]);
  await expect(rows(page)).toHaveCount(LONG_LIST.length);
  await page.evaluate(() => window.scrollTo(0, 0));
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

// US-03 AK 3: one list to tick off; "Fehlt" works as a shopping list.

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
  const firstAction = page.getByRole("button", {
    name: "Mehrere Zutaten auswählen",
  });
  let writes = 0;
  await page.route("**/api/pantry/*", (route) => {
    if (route.request().method() === "PUT") writes++;
    return route.continue();
  });
  await firstAction.click();
  const picker = page.getByRole("dialog", { name: "Zutaten auswählen" });
  await expect(picker.getByRole("heading")).toBeFocused();
  await picker.getByRole("checkbox", { name: "Reis", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(firstAction).toBeFocused();
  expect(writes).toBe(0);

  await firstAction.click();
  await picker.getByRole("checkbox", { name: "Reis", exact: true }).check();
  await picker.getByRole("button", { name: "Auswahl hinzufügen" }).click();
  await expect(picker).toBeHidden();
  await expect(rows(page)).toHaveText([/Reis/]);
  expect(writes).toBe(1);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.getByRole("link", { name: "Was kann ich kochen?" }).click();
  // This is the intentional cooking entry point, rather than ordinary archive
  // navigation. It must not need a second tap to discover matching examples.
  await expect(page).toHaveURL(/\/recipes\?cook=1$/);
  await expect(
    page.getByText("Beispielrezepte entdecken", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Sortieren")).toHaveValue("pantry");
  const suggestion = page.locator(".starter-catalog__card").first();
  await expect(suggestion).toBeVisible();
  await expect(suggestion.locator(".starter-catalog__matching")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Erstes Rezept schreiben" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.goto("/pantry");
  await useUp(page, ["Reis"]);
  await filterPill(page, "Da 0").click();
  await page.getByRole("button", { name: "Was fehlt?" }).click();
  await expect(rows(page)).toHaveText([/Reis/]);

  await page.goto("/recipes");
  await page.getByRole("link", { name: "Erstes Rezept schreiben" }).click();
  await expect(page).toHaveURL(/\/recipes\/new$/);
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
