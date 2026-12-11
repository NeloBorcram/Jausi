import { expect, test, type Locator, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// US-13 on a phone (issue #97): every match is listed, in a list of bounded height that
// scrolls and stays usable above the bottom navigation.

const field = (page: Page) => page.getByRole("combobox", { name: "Zutat" });
const list = (page: Page) => page.getByRole("listbox");
const options = (page: Page) => list(page).getByRole("option");
const selected = (page: Page) =>
  list(page).getByRole("option", { selected: true });

/** Number of catalog ingredients whose name contains the text. */
async function matchCount(page: Page, text: string): Promise<number> {
  const response = await page.request.get("/api/ingredients");
  const catalog = (await response.json()) as { name: string }[];
  return catalog.filter((i) => i.name.toLocaleLowerCase("de").includes(text))
    .length;
}

async function typeA(page: Page): Promise<void> {
  await field(page).fill("a");
  await expect(options(page).first()).toBeVisible();
}

/** true when the middle of the element is on screen and nothing covers it. */
async function uncovered(target: Locator): Promise<boolean> {
  return target.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    );
    return hit !== null && el.contains(hit);
  });
}

test.beforeEach(async ({ page }) => {
  await register(page, uniqueEmail());
});

test("every match is listed", async ({ page }) => {
  const expected = await matchCount(page, "a");
  expect(expected).toBeGreaterThan(20);

  await typeA(page);

  await expect(options(page)).toHaveCount(expected);
});

test("the list has a bounded height, scrolls and ends above the bottom navigation", async ({
  page,
}) => {
  await typeA(page);

  const size = await list(page).evaluate((el) => ({
    client: el.clientHeight,
    scroll: el.scrollHeight,
    overflow: getComputedStyle(el).overflowY,
    bottom: el.getBoundingClientRect().bottom,
    screen: window.innerHeight,
  }));
  const bar = (await page
    .getByRole("navigation", { name: "Hauptnavigation" })
    .boundingBox())!;
  expect.soft(size.client, "list height").toBeLessThan(size.screen);
  expect.soft(size.scroll, "content height").toBeGreaterThan(size.client);
  expect.soft(["auto", "scroll"]).toContain(size.overflow);
  expect.soft(size.bottom, "bottom of the list").toBeLessThanOrEqual(bar.y);
});

for (const view of ["/pantry", "/recipes/new"]) {
  test(`arrow keys keep the selected option in view on ${view}`, async ({
    page,
  }) => {
    await page.goto(view);
    await typeA(page);

    for (let step = 0; step < 15; step++) await field(page).press("ArrowDown");
    await expect.poll(() => uncovered(selected(page)), "going down").toBe(true);
    // The list scrolls, not the page past the input.
    await expect(field(page)).toBeInViewport();

    // Wrap around: first option, then up to the last one. 15 x ArrowDown from no
    // selection ends on the 15th option (#196), 14 x ArrowUp goes back to the first.
    for (let step = 0; step < 14; step++) await field(page).press("ArrowUp");
    await expect(options(page).first()).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect
      .poll(() => uncovered(selected(page)), "back at top")
      .toBe(true);
    await field(page).press("ArrowUp");
    await expect(options(page).last()).toHaveAttribute("aria-selected", "true");
    await expect.poll(() => uncovered(selected(page)), "last").toBe(true);
  });
}

test("ArrowDown opens the list again after Escape", async ({ page }) => {
  await typeA(page);
  await field(page).press("Escape");
  await expect(list(page)).toHaveCount(0);

  await field(page).press("ArrowDown");

  await expect(options(page).first()).toBeVisible();
  await expect(field(page)).toHaveValue("a");
  await expect(selected(page)).toHaveCount(1);
});
