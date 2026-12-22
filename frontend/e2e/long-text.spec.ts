import { expect, test, type Locator, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail, openEditPage } from "./helpers";

// Long text and large text must wrap instead of widening the page (issue #101,
// NFR-01, WCAG 1.4.4 and 1.4.10).

// 100 characters (the maximum) without a space.
const MAX_NAME = "Kaiserschmarrn".repeat(8).slice(0, 100);
const MAX_QUANTITY = "x".repeat(50);
const LONG_LINE = "Donaudampfschifffahrtskapitaen".repeat(7).slice(0, 200);

async function createRecipe(
  page: Page,
  name: string,
  ingredients: string[],
  { quantity = "", instructions = "Kochen." } = {},
): Promise<string> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  for (const ingredient of ingredients) await addIngredient(page, ingredient);
  if (quantity)
    await page.getByLabel(`Menge für ${ingredients[0]}`).fill(quantity);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill(instructions);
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

/** "+n" is on screen and not cut off by a clipping ancestor. */
async function expectRestCountShown(line: Locator): Promise<void> {
  const shown = await line.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const start = node.textContent!.indexOf("+");
      if (start < 0) continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, node.textContent!.trimEnd().length);
      const r = range.getBoundingClientRect();
      if (r.width === 0 || r.left < 0) return false;
      if (r.right > document.documentElement.clientWidth + 0.5) return false;
      for (let a = node.parentElement; a; a = a.parentElement) {
        if (getComputedStyle(a).overflowX === "visible") continue;
        if (a === document.documentElement || a === document.body) continue;
        const box = a.getBoundingClientRect();
        if (r.left < box.left - 0.5 || r.right > box.right + 0.5) return false;
      }
      return true;
    }
    return false;
  });
  expect.soft(shown, "'+n' is fully shown").toBe(true);
}

/** Words of an element's text that are spread over more than one line. */
async function brokenWords(target: Locator): Promise<string[]> {
  return target.evaluate((el) => {
    const node = [...el.childNodes].find(
      (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "",
    )!;
    return [...node.textContent!.matchAll(/\S+/g)]
      .filter((match) => {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const tops = [...range.getClientRects()]
          .filter((r) => r.width > 0)
          .map((r) => Math.round(r.top));
        return new Set(tops).size > 1;
      })
      .map((match) => match[0]);
  });
}

test("maximum texts without spaces wrap in archive and recipe", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  const path = await createRecipe(page, MAX_NAME, ["Reis"], {
    quantity: MAX_QUANTITY,
    instructions: LONG_LINE,
  });
  for (const width of [320, 360, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/recipes");
    await expect(
      page.getByRole("link", { name: MAX_NAME, exact: true }),
    ).toBeVisible();
    await expectNoSideScroll(page, "archive");
    const badge = (await page
      .getByText("1 fehlt", { exact: true })
      .boundingBox())!;
    expect
      .soft(badge.x + badge.width, `${width}px: right edge of the status badge`)
      .toBeLessThanOrEqual(width);

    await page.goto(path);
    const heading = page.getByRole("heading", { name: MAX_NAME, level: 1 });
    await expect(heading).toBeVisible();
    const mark = page.getByText("fehlt", { exact: true });
    await expect(mark).toBeVisible();
    await expectNoSideScroll(page, "recipe");
    const box = (await mark.boundingBox())!;
    expect
      .soft(box.x + box.width, `${width}px: right edge of the missing mark`)
      .toBeLessThanOrEqual(width);
    for (const el of [heading, page.locator("ol.steps .step-text").first()]) {
      const fits = await el.evaluate(
        (node) => node.scrollWidth <= node.clientWidth + 1,
      );
      expect.soft(fits, `${width}px: text wraps inside its box`).toBe(true);
    }
  }
});

test("archive cards keep a short name whole and '+n' of the missing ingredients, also with 200 % text", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await createRecipe(page, "Pfannkuchen", ["Roggenmehl"]);
  await createRecipe(page, "Brot", [
    "Getrocknete Tomaten",
    "Sonnenblumenkerne",
    "Frühlingszwiebel",
  ]);
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/recipes");
    const name = page.getByRole("link", { name: "Pfannkuchen", exact: true });
    await expect(name).toBeVisible();
    const card = page
      .getByRole("listitem")
      .filter({ has: page.getByRole("link", { name: "Brot", exact: true }) });
    const line = card.getByText(/^Es fehlt:/);
    await expect(line).toBeVisible();
    await expect(line).toContainText("+1");
    expect
      .soft(await lineCount(line), `${width}px: lines of the missing names`)
      .toBe(1);
    await expectNoSideScroll(page, "archive");
    await expectRestCountShown(line);

    await doubleTextSize(page);
    await expectNoSideScroll(page, "archive at 200 %");
    await expectRestCountShown(line);
    await expect(card.getByText("3 fehlen", { exact: true })).toBeVisible();
    expect
      .soft(await lineCount(name), `${width}px: lines of 'Pfannkuchen'`)
      .toBe(1);
  }
});

// A word that fits the card must not be broken just because the status badge is beside the
// title. A longer one starts on the first line and never leaves the card (chip rule, #172).
test("card titles break only between words and never run into the badge or out of the card", async ({
  page,
}) => {
  const tooLong = "Donaudampfschifffahrtsgesellschaft";
  const fitting = [
    "Frühlingszwiebelaufstrich",
    "Cremiger Frühlingszwiebelaufstrich",
  ];
  await register(page, uniqueEmail());
  for (const name of [tooLong, ...fitting])
    await createRecipe(page, name, ["Reis"]);

  for (const [width, names] of [
    [320, [tooLong]],
    [360, [tooLong, ...fitting]],
  ] as const) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/recipes");
    await expect(page.getByText("1 fehlt", { exact: true })).toHaveCount(3);
    await expectNoSideScroll(page, "archive");
    for (const name of names) {
      const what = `${width}px "${name}"`;
      const link = page.getByRole("link", { name, exact: true });
      const geometry = await link.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = [...range.getClientRects()].filter((r) => r.width > 0);
        const li = el.closest("li")!;
        const card = li.getBoundingClientRect();
        const chip = li.querySelector(".badge")!.getBoundingClientRect();
        return {
          gapAbove:
            lines[0]!.top -
            el.getBoundingClientRect().top -
            parseFloat(getComputedStyle(el).paddingTop),
          inCard: lines.every(
            (r) => r.left >= card.left && r.right <= card.right,
          ),
          inBadge: lines.some(
            (r) =>
              r.left < chip.right &&
              r.right > chip.left &&
              r.top < chip.bottom &&
              r.bottom > chip.top,
          ),
        };
      });
      expect.soft(geometry.inCard, `${what}: inside the card`).toBe(true);
      expect.soft(geometry.inBadge, `${what}: runs into the badge`).toBe(false);
      if (name === tooLong)
        expect
          .soft(geometry.gapAbove, `${what}: starts on the first line`)
          .toBeLessThan(10);
      else
        expect
          .soft(await brokenWords(link), `${what}: words broken apart`)
          .toEqual([]);
    }
  }
});

test("recipe form: an ingredient name is not broken at 320 px and stays in its card with 200 % text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await addIngredient(page, "Roggenmehl");
  const name = page.getByText("Roggenmehl", { exact: true });
  await expect(name).toBeVisible();
  expect.soft(await lineCount(name), "new: lines of the name").toBe(1);
  await expectNoSideScroll(page, "recipe create");

  await page.getByLabel("Name", { exact: true }).fill("Brot");
  await page.getByLabel("Menge für Roggenmehl").fill("500 g");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Backen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await openEditPage(page);
  await expect(page.getByLabel("Menge für Roggenmehl")).toBeVisible();
  expect.soft(await lineCount(name), "edit: lines of the name").toBe(1);
  await expectNoSideScroll(page, "recipe edit");

  await doubleTextSize(page);
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 640 });
    await expectNoSideScroll(page, "recipe edit at 200 %");
    // UX decision: the name may break inside the word only as an emergency brake.
    expect
      .soft(await lineCount(name), `${width}px, 200 %: lines of the name`)
      .toBeLessThanOrEqual(2);
    const fits = await name.evaluate(
      (el) =>
        el.getBoundingClientRect().right <=
        el.closest("li")!.getBoundingClientRect().right + 0.5,
    );
    expect.soft(fits, `${width}px, 200 %: name inside its card`).toBe(true);
  }
});
