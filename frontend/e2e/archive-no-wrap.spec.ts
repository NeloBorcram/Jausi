import { expect, test, type Locator, type Page } from "@playwright/test";
import { register, uniqueEmail, xsrf } from "./helpers";

// Archive at 320 px in German and English: filter buttons and card chips stay on one line,
// also with two-digit counts; the "missing" list has no space before its commas (NFR-01). The
// order of the names (#210) is checked along the way, its rules are in recipeOrder.test.ts.

test.use({ viewport: { width: 320, height: 640 } });

const FULL_RECIPES = 12;
const ALL_RECIPES = FULL_RECIPES + 3;

const TEXTS = {
  de: {
    filterAll: `Alle ${ALL_RECIPES}`,
    filterFull: `Alles da ${FULL_RECIPES}`,
    chipOk: "✓ alles da",
    chipOkName: "alles da",
    chipOne: "1 fehlt",
    chipMany: "3 fehlen",
    missingPrefix: "Es fehlt: ",
  },
  en: {
    filterAll: `All ${ALL_RECIPES}`,
    filterFull: `Can cook ${FULL_RECIPES}`,
    chipOk: "✓ can cook",
    chipOkName: "can cook",
    chipOne: "1 missing",
    chipMany: "3 missing",
    missingPrefix: "Missing: ",
  },
} as const;

async function ingredientId(page: Page, name: string): Promise<number> {
  const response = await page.request.get(
    `/api/ingredients?search=${encodeURIComponent(name)}`,
  );
  expect(response.ok()).toBe(true);
  const list = (await response.json()) as { id: number; name: string }[];
  const match = list.find((i) => i.name === name);
  expect(match, `ingredient ${name} in catalog`).toBeDefined();
  return match!.id;
}

async function createRecipe(
  page: Page,
  name: string,
  ingredientIds: number[],
): Promise<void> {
  const post = await page.request.post("/api/recipes", {
    headers: await xsrf(page),
    data: {
      name,
      ingredients: ingredientIds.map((ingredientId) => ({ ingredientId })),
      instructions: "Kochen.",
    },
  });
  expect(post.ok(), `POST /recipes ${name}`).toBe(true);
}

/** Pantry Reis + Tomate; 12 complete recipes, one with 1 missing, one with 3 missing, one missing Gewürznelke/Cloves and Zwiebel/Onion. */
async function prepare(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  const [reis, tomate, ei, paprika, zwiebel, nelke] = await Promise.all(
    ["Reis", "Tomate", "Ei", "Paprika", "Zwiebel", "Gewürznelke"].map((n) =>
      ingredientId(page, n),
    ),
  );
  for (const id of [reis!, tomate!]) {
    const put = await page.request.put(`/api/pantry/${id}`, {
      headers: await xsrf(page),
    });
    expect(put.ok(), `PUT /pantry/${id}`).toBe(true);
  }
  for (let i = 1; i <= FULL_RECIPES; i++) {
    await createRecipe(page, `Reis ${i}`, [reis!, tomate!]);
  }
  await createRecipe(page, "Eierreis", [reis!, ei!]);
  await createRecipe(page, "Gemüsereis", [reis!, ei!, paprika!, zwiebel!]);
  // A short name over 5 characters ("Cloves") got a gap before the comma (EN, 320 px).
  await createRecipe(page, "Nelkenreis", [reis!, nelke!, zwiebel!]);
}

/** Number of text lines in the element: distinct line tops of its text rectangles. */
async function lineCount(element: Locator): Promise<number> {
  return element.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const tops: number[] = [];
    for (const r of Array.from(range.getClientRects())) {
      if (r.width === 0 || r.height === 0) continue;
      if (!tops.some((t) => Math.abs(t - r.top) < r.height / 2)) {
        tops.push(r.top);
      }
    }
    return tops.length;
  });
}

async function expectOneLine(element: Locator, what: string): Promise<void> {
  await expect(element).toBeVisible();
  expect(await lineCount(element), `${what}: lines`).toBe(1);
  const size = await element.evaluate((el) => ({
    scroll: el.scrollWidth,
    client: el.clientWidth,
  }));
  expect(
    size.scroll,
    `${what}: scrollWidth <= clientWidth`,
  ).toBeLessThanOrEqual(size.client);
}

test("archive at 320 px: chips and filter pills on one line, clean missing lists, names in natural order (de and en)", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await prepare(page);
  for (const locale of ["de", "en"] as const) {
    const text = TEXTS[locale];
    await page.evaluate((l) => localStorage.setItem("jausi.locale", l), locale);
    await page.goto("/recipes");
    await expect(page.locator(".card")).toHaveCount(ALL_RECIPES);

    await test.step(`${locale}: numbers in names count by value (#210)`, async () => {
      await expect(page.locator(".card .card-link")).toHaveText([
        "Eierreis",
        "Gemüsereis",
        "Nelkenreis",
        ...Array.from({ length: FULL_RECIPES }, (_, i) => `Reis ${i + 1}`),
      ]);
    });

    await test.step(`${locale}: chips`, async () => {
      const okChips = page.locator(".card .badge-ok");
      await expect(okChips).toHaveCount(FULL_RECIPES);
      await expect.soft(okChips.first()).toHaveText(text.chipOk);
      const check = okChips.first().locator('[aria-hidden="true"]');
      await expect.soft(check).toHaveText("✓");
      const name = await okChips.first().evaluate((el) =>
        Array.from(el.childNodes)
          .filter(
            (n) => !(n instanceof Element && n.getAttribute("aria-hidden")),
          )
          .map((n) => n.textContent)
          .join("")
          .trim(),
      );
      expect.soft(name, "accessible name of the chip").toBe(text.chipOkName);

      const one = page
        .locator(".card")
        .filter({ hasText: "Eierreis" })
        .locator(".badge");
      const many = page
        .locator(".card")
        .filter({ hasText: "Gemüsereis" })
        .locator(".badge");
      await expect(one).toHaveText(text.chipOne);
      await expect(many).toHaveText(text.chipMany);
      for (const [chip, what] of [
        [okChips.first(), text.chipOk],
        [one, text.chipOne],
        [many, text.chipMany],
      ] as const) {
        await expectOneLine(chip, what);
      }
    });

    await test.step(`${locale}: missing lists, no space before a comma, no double space`, async () => {
      const lines = page.locator(".card .missing-line");
      await expect(lines).toHaveCount(3);
      for (const line of await lines.all()) {
        const content = (await line.textContent()) ?? "";
        expect(content.startsWith(text.missingPrefix), content).toBe(true);
        expect(content, "space before comma").not.toMatch(/\s,/);
        expect(content, "double space").not.toMatch(/\s{2}/);
      }
      // Also on screen: the comma follows the end of the name's text directly.
      for (const line of await lines.all()) {
        const gaps = await line.evaluate((el) => {
          const result: number[] = [];
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let lastRight: number | null = null;
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const content = n.textContent!;
            const range = document.createRange();
            const comma = content.indexOf(",");
            if (comma >= 0 && lastRight !== null) {
              range.setStart(n, comma);
              range.setEnd(n, comma + 1);
              result.push(range.getBoundingClientRect().left - lastRight);
            }
            range.selectNodeContents(n);
            const rects = Array.from(range.getClientRects());
            if (rects.length) lastRight = rects[rects.length - 1]!.right;
          }
          return result;
        });
        for (const gap of gaps) {
          expect(gap, "visible space before comma (px)").toBeLessThanOrEqual(1);
        }
      }
      const many = page
        .locator(".card")
        .filter({ hasText: "Gemüsereis" })
        .locator(".missing-line");
      expect((await many.textContent()) ?? "").toMatch(
        new RegExp(`^${text.missingPrefix}[^,]+, [^,]+ \\+1$`),
      );
    });

    await test.step(`${locale}: filter pills side by side, no sideways scrolling, readable`, async () => {
      const group = page.locator(".filter-pills");
      const all = group.getByRole("button").nth(0);
      const full = group.getByRole("button").nth(1);
      for (const [button, label] of [
        [all, text.filterAll],
        [full, text.filterFull],
      ] as const) {
        await expect.soft(button).toHaveText(label);
        await expectOneLine(button, label);
        const fontSize = await button.evaluate((el) =>
          parseFloat(getComputedStyle(el).fontSize),
        );
        expect(fontSize, `${label}: font size`).toBeGreaterThanOrEqual(15);
      }
      // Both states of the filter.
      await full.click();
      await expect(full).toHaveAttribute("aria-pressed", "true");
      await expectOneLine(all, text.filterAll);
      await expectOneLine(full, text.filterFull);
      const a = (await all.boundingBox())!;
      const f = (await full.boundingBox())!;
      expect(Math.abs(a.y - f.y), "same row").toBeLessThan(1);
      // Pills have the width of their content (design rule 10: never scroll sideways).
      expect(f.x, "in reading order").toBeGreaterThan(a.x);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
        "no sideways scrolling",
      ).toBe(true);
    });
  }
});
