import { expect, test, type Locator, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail, openEditPage } from "./helpers";

// Long text and large text must wrap instead of widening the page (issue #101,
// NFR-01, WCAG 1.4.4 and 1.4.10).

const SMALL = { width: 320, height: 640 };
const PHONE = { width: 360, height: 740 };
// 90 and 100 characters (the maximum) without a space.
const LONG_NAME = "Donaudampfschiff".repeat(6).slice(0, 90);
const MAX_NAME = "Kaiserschmarrn".repeat(8).slice(0, 100);
const MAX_QUANTITY = "x".repeat(50);

async function createRecipe(
  page: Page,
  name: string,
  ingredient: string,
  quantity?: string,
): Promise<string> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await addIngredient(page, ingredient);
  if (quantity) await page.getByLabel(`Menge für ${ingredient}`).fill(quantity);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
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

for (const viewport of [SMALL, PHONE]) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport });

    for (const name of [LONG_NAME, MAX_NAME]) {
      test(`a recipe name of ${name.length} characters wraps in archive and detail`, async ({
        page,
      }) => {
        await register(page, uniqueEmail());
        const path = await createRecipe(page, name, "Reis");

        await page.goto("/recipes");
        const link = page.getByRole("link", { name, exact: true });
        await expect(link).toBeVisible();
        await expectNoSideScroll(page, "archive");
        const badge = page.getByText("1 fehlt", { exact: true });
        const box = (await badge.boundingBox())!;
        expect
          .soft(box.x + box.width, "right edge of the status badge")
          .toBeLessThanOrEqual(viewport.width);

        await page.goto(path);
        await expect(
          page.getByRole("heading", { name, level: 1 }),
        ).toBeVisible();
        await expectNoSideScroll(page, "recipe");
      });
    }

    test("a quantity without spaces wraps in the recipe view", async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      await createRecipe(page, "Reisbrei", "Reis", MAX_QUANTITY);

      const mark = page.getByText("fehlt", { exact: true });
      await expect(mark).toBeVisible();
      await expectNoSideScroll(page, "recipe");
      const box = (await mark.boundingBox())!;
      expect
        .soft(box.x + box.width, "right edge of the missing mark")
        .toBeLessThanOrEqual(viewport.width);
    });

    test("200 % text size: the archive fits and keeps a short name whole", async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      await createRecipe(page, "Pfannkuchen", "Roggenmehl");

      await page.goto("/recipes");
      const link = page.getByRole("link", { name: "Pfannkuchen", exact: true });
      await expect(link).toBeVisible();
      await doubleTextSize(page);
      await expectNoSideScroll(page, "archive");
      expect.soft(await lineCount(link), "lines of 'Pfannkuchen'").toBe(1);
    });

    test("200 % text size: the recipe edit form fits, the ingredient name stays at least 15 px and inside its card", async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      const path = await createRecipe(page, "Brot", "Roggenmehl", "500 g");

      await page.goto(`${path}/edit`);
      const name = page.getByText("Roggenmehl", { exact: true });
      await expect(name).toBeVisible();
      await doubleTextSize(page);
      await expectNoSideScroll(page, "recipe edit");
      // UX decision: the name keeps its size (>= 15 px) and may break inside the word only as
      // an emergency brake (1 to 2 lines); it must not overflow its card.
      const lines = await lineCount(name);
      expect.soft(lines, "lines of 'Roggenmehl'").toBeGreaterThanOrEqual(1);
      expect.soft(lines, "lines of 'Roggenmehl'").toBeLessThanOrEqual(2);
      const size = await name.evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      );
      expect.soft(size, "font size of the name").toBeGreaterThanOrEqual(15);
      const fits = await name.evaluate((el) => {
        const card = el.closest("li");
        if (!card) return false;
        return (
          el.getBoundingClientRect().right <=
          card.getBoundingClientRect().right + 0.5
        );
      });
      expect.soft(fits, "name inside its card").toBe(true);
    });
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

for (const viewport of [SMALL, PHONE]) {
  test.describe(`missing ingredients on the card at ${viewport.width}px`, () => {
    test.use({ viewport });

    test("long names stay on one line and keep '+n'; 200 % text fits", async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      await page.goto("/recipes/new");
      await page.getByLabel("Name", { exact: true }).fill("Brot");
      for (const ingredient of [
        "Getrocknete Tomaten",
        "Sonnenblumenkerne",
        "Frühlingszwiebel",
      ]) {
        await addIngredient(page, ingredient);
      }
      await page
        .getByRole("textbox", { name: "Zubereitung", exact: true })
        .fill("Backen.");
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(
        page.getByRole("heading", { name: "Brot", level: 1 }),
      ).toBeVisible();

      await page.goto("/recipes");
      const line = page.getByRole("listitem").getByText(/^Es fehlt:/);
      await expect(line).toBeVisible();
      await expect(line).toContainText("+1");
      expect.soft(await lineCount(line), "lines of the names").toBe(1);
      await expectNoSideScroll(page, "archive");
      await expectRestCountShown(line);

      await doubleTextSize(page);
      await expectNoSideScroll(page, "archive at 200 %");
      await expectRestCountShown(line);
      await expect(page.getByText("3 fehlen", { exact: true })).toBeVisible();
    });
  });
}

test.describe("recipe form at 320px", () => {
  test.use({ viewport: SMALL });

  test("an ingredient name is not broken in the middle of the word", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.goto("/recipes/new");
    await addIngredient(page, "Roggenmehl");
    const name = page.getByText("Roggenmehl", { exact: true });
    await expect(name).toBeVisible();
    expect.soft(await lineCount(name), "new: lines of the name").toBe(1);
    await expectNoSideScroll(page, "recipe create");

    await page.getByLabel("Name", { exact: true }).fill("Brot");
    await page
      .getByRole("textbox", { name: "Zubereitung", exact: true })
      .fill("Backen.");
    await page.getByRole("button", { name: "Speichern" }).click();
    await openEditPage(page);
    await expect(page.getByLabel("Menge für Roggenmehl")).toBeVisible();
    expect.soft(await lineCount(name), "edit: lines of the name").toBe(1);
    await expectNoSideScroll(page, "recipe edit");
  });
});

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

// A word that fits the card must not be broken just because the status badge is beside the title.
for (const width of [360, 390]) {
  test.describe(`long word in a card title at ${width}px`, () => {
    test.use({ viewport: { width, height: 740 } });

    for (const name of [
      "Frühlingszwiebelaufstrich",
      "Cremiger Frühlingszwiebelaufstrich",
    ]) {
      test(`"${name}" breaks only between words`, async ({ page }) => {
        await register(page, uniqueEmail());
        await createRecipe(page, name, "Reis");

        await page.goto("/recipes");
        const link = page.getByRole("link", { name, exact: true });
        await expect(link).toBeVisible();
        const badge = page.getByText("1 fehlt", { exact: true });
        await expect(badge).toBeVisible();

        expect.soft(await brokenWords(link), "words broken apart").toEqual([]);
        await expectNoSideScroll(page, "archive");
        const box = (await badge.boundingBox())!;
        const overlaps = await link.evaluate((el, b) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return [...range.getClientRects()].some(
            (r) =>
              r.left < b.x + b.width &&
              r.right > b.x &&
              r.top < b.y + b.height &&
              r.bottom > b.y,
          );
        }, box);
        expect.soft(overlaps, "title text runs into the badge").toBe(false);
      });
    }
  });
}

// Chip rule (#172): the chip sits right in the first title line. Only when the first word does
// not fit beside it, the chip moves below the title, left-aligned, 4 to 6 px below the last
// title line. The name always starts on the first line and never leaves the card.
for (const width of [320, 360]) {
  test.describe(`long single word in a card title at ${width}px`, () => {
    test.use({ viewport: { width, height: 640 } });

    test("starts on the first line, chip below it, inside the card", async ({
      page,
    }) => {
      const name = "Donaudampfschifffahrtsgesellschaft";
      await register(page, uniqueEmail());
      await createRecipe(page, name, "Reis");

      await page.goto("/recipes");
      const link = page.getByRole("link", { name, exact: true });
      await expect(link).toBeVisible();
      const badge = page.getByText("1 fehlt", { exact: true });
      await expect(badge).toBeVisible();

      const geometry = await link.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = [...range.getClientRects()].filter((r) => r.width > 0);
        const card = el.closest("li")!.getBoundingClientRect();
        const chip = el
          .closest("li")!
          .querySelector(".badge")!
          .getBoundingClientRect();
        return {
          gapAbove:
            lines[0]!.top -
            el.getBoundingClientRect().top -
            parseFloat(getComputedStyle(el).paddingTop),
          textLeft: Math.min(...lines.map((r) => r.left)),
          textRight: Math.max(...lines.map((r) => r.right)),
          textBottom: Math.max(...lines.map((r) => r.bottom)),
          card: { left: card.left, right: card.right },
          chip: { top: chip.top, left: chip.left },
        };
      });
      expect
        .soft(geometry.gapAbove, "space above the first text line")
        .toBeLessThan(10);
      expect
        .soft(geometry.textRight, "title stays inside the card")
        .toBeLessThanOrEqual(geometry.card.right);
      expect
        .soft(geometry.textLeft, "title stays inside the card")
        .toBeGreaterThanOrEqual(geometry.card.left);
      const below = geometry.chip.top - geometry.textBottom;
      expect
        .soft(below, "chip 4 to 6 px below the title")
        .toBeGreaterThanOrEqual(4);
      expect
        .soft(below, "chip 4 to 6 px below the title")
        .toBeLessThanOrEqual(6);
      expect
        .soft(
          Math.abs(geometry.chip.left - geometry.textLeft),
          "chip left-aligned with the title",
        )
        .toBeLessThanOrEqual(2);
    });
  });
}

// At 320px the badge is the last thing in a complete card and needs room below it.
test.describe("badge of a complete card at 320px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("keeps a distance from the lower card edge", async ({ page }) => {
    await register(page, uniqueEmail());
    await page.goto("/pantry");
    await addIngredient(page, "Reis");
    await createRecipe(page, "Reispfanne", "Reis");

    await page.goto("/recipes");
    const badge = page.getByText("✓ alles da", { exact: true });
    await expect(badge).toBeVisible();

    const space = await badge.evaluate(
      (el) =>
        el.closest("li")!.getBoundingClientRect().bottom -
        el.getBoundingClientRect().bottom,
    );
    expect(space, "space below the badge").toBeGreaterThanOrEqual(6);
  });
});
