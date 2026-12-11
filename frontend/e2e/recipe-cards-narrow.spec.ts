import { expect, test, type Locator, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Recipe cards at 320 px: both named missing ingredients stay recognisable, a long recipe
// name breaks between words and keeps its distance to the line below (NFR-01).

test.use({ viewport: { width: 320, height: 640 } });

async function createRecipe(
  page: Page,
  name: string,
  ingredients: string[],
): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  for (const ingredient of ingredients) await addIngredient(page, ingredient);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Backen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await page.goto("/recipes");
}

/**
 * How many leading characters of `part` are on screen, not cut off by a clipping
 * ancestor, whatever elements the line is built from.
 */
async function shownCharacters(line: Locator, part: string): Promise<number> {
  return line.evaluate((el, wanted) => {
    const characters: { node: Node; offset: number }[] = [];
    let text = "";
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const content = node.textContent!;
      for (let offset = 0; offset < content.length; offset++) {
        characters.push({ node, offset });
      }
      text += content;
    }
    const start = text.indexOf(wanted);
    if (start < 0) return -1;
    let shown = 0;
    for (; shown < wanted.length; shown++) {
      const { node, offset } = characters[start + shown]!;
      const range = document.createRange();
      range.setStart(node, offset);
      range.setEnd(node, offset + 1);
      const r = range.getBoundingClientRect();
      if (r.width === 0 && wanted[shown] !== " ") break;
      let clipped = r.right > document.documentElement.clientWidth + 0.5;
      for (let a = node.parentElement; a; a = a.parentElement) {
        if (a === document.body || a === document.documentElement) break;
        if (getComputedStyle(a).overflowX === "visible") continue;
        const box = a.getBoundingClientRect();
        if (r.left < box.left - 0.5 || r.right > box.right + 0.5)
          clipped = true;
      }
      if (clipped) break;
    }
    return shown;
  }, part);
}

test("long missing names: both stay partly visible", async ({ page }) => {
  // Missing ingredients are named alphabetically: the long one comes first.
  await createRecipe(page, "Brot", [
    "Getrocknete Tomaten",
    "Sonnenblumenkerne",
    "Stangensellerie",
    "Süßkartoffel",
  ]);
  const line = page.getByRole("listitem").getByText(/^Es fehlt:/);
  await expect(line).toContainText("+2");
  // The names the card itself chose, in its order.
  const text = (await line.textContent())!;
  const named = text
    .replace(/^Es fehlt:\s*/, "")
    .replace(/\s*\+2\s*$/, "")
    .split(",")
    .map((name) => name.trim());
  expect(named).toHaveLength(2);
  for (const name of named) {
    expect
      .soft(
        await shownCharacters(line, name),
        `visible characters of "${name}"`,
      )
      .toBeGreaterThanOrEqual(3);
  }
  expect(await shownCharacters(line, "+2"), "'+2' is fully shown").toBe(2);
});

const LONG_TITLE = "Sonnenblumenkernbrot mit Frühlingszwiebelaufstrich";

/** The words of an element's text that are spread over more than one line. */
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
        const tops = [...range.getClientRects()].map((r) => Math.round(r.top));
        return new Set(tops).size > 1;
      })
      .map((match) => match[0]);
  });
}

/** Bottom of the last text line (or top of the first) of an element. */
async function textEdge(
  target: Locator,
  edge: "top" | "bottom",
): Promise<number> {
  return target.evaluate((el, side) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0);
    return side === "top"
      ? Math.min(...rects.map((r) => r.top))
      : Math.max(...rects.map((r) => r.bottom));
  }, edge);
}

test("a long recipe name breaks only between words", async ({ page }) => {
  await createRecipe(page, LONG_TITLE, ["Reis"]);
  const title = page.getByRole("link", { name: LONG_TITLE, exact: true });
  await expect(title).toBeVisible();
  expect(await brokenWords(title), "words broken apart").toEqual([]);
});

test("a long recipe name keeps its distance to the missing line", async ({
  page,
}) => {
  await createRecipe(page, LONG_TITLE, ["Reis"]);
  const title = page.getByRole("link", { name: LONG_TITLE, exact: true });
  const line = page.getByRole("listitem").getByText(/^Es fehlt:/);
  await expect(line).toBeVisible();
  // The badge may sit between the two (it moves below the name on narrow cards).
  const gap = (await textEdge(line, "top")) - (await textEdge(title, "bottom"));
  expect(gap, "space between name and 'Es fehlt'").toBeGreaterThanOrEqual(6);
});
