import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";

// Issue #241: the recipe page as three cards (head, ingredients, preparation). What it shows,
// that every section opens in place, and that long and large text fits.

const MIN_TARGET_PX = 44;
const STEPS = "Reis kochen.\n\n  Paprika schneiden.  \nAlles mischen.";

async function createRecipe(
  page: Page,
  name: string,
  lines: [string, string][],
  instructions = STEPS,
): Promise<string> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  for (const [ingredient, quantity] of lines) {
    await addIngredient(page, ingredient);
    await page.getByLabel(`Menge für ${ingredient}`).fill(quantity);
  }
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill(instructions);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** Pantry Reis; recipe Paprikareis with Reis (there), Ei and Paprika (missing). */
async function prepare(page: Page): Promise<string> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  return createRecipe(page, "Paprikareis", [
    ["Reis", "200 g"],
    ["Ei", "2 Stück"],
    ["Paprika", "1 EL"],
  ]);
}

const rows = (page: Page) => page.locator("ul.ingredients > li");
const steps = (page: Page) => page.locator("ol.steps > li");

async function box(target: Locator) {
  const b = await target.boundingBox();
  expect(b, "element has a box").not.toBeNull();
  return b!;
}

/** The boxes of two elements do not cover each other. */
async function expectNoOverlap(a: Locator, b: Locator, what: string) {
  const [x, y] = [await box(a), await box(b)];
  const width = Math.min(x.x + x.width, y.x + y.width) - Math.max(x.x, y.x);
  const height = Math.min(x.y + x.height, y.y + y.height) - Math.max(x.y, y.y);
  expect(width > 1 && height > 1, `${what}: overlap`).toBe(false);
}

async function expectNoSideScroll(page: Page, what: string): Promise<void> {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, `${what}: page width`).toBeLessThanOrEqual(client);
}

/** Edit buttons show only an icon: at least 44x44 px, named by aria-label. */
async function expectIconButton(edit: Locator): Promise<void> {
  await expect(edit).toBeVisible();
  const b = await box(edit);
  expect(b.width, "icon button width").toBeGreaterThanOrEqual(MIN_TARGET_PX);
  expect(b.height, "icon button height").toBeGreaterThanOrEqual(MIN_TARGET_PX);
  await expect(edit.locator("svg[aria-hidden='true']")).toHaveCount(1);
  await expect(edit).toHaveText("");
}

/** Each card's title stays on one line and its edit button beside or below it, in the card. */
async function expectCardHeads(page: Page, what: string): Promise<void> {
  const head = page.locator("[data-testid='recipe-head']");
  const cards = [
    { card: head, title: head.getByRole("heading", { level: 1 }) },
    ...["Zutaten", "Zubereitung"].map((name) => {
      const card = page.getByRole("region", { name });
      return { card, title: card.getByRole("heading", { name, level: 2 }) };
    }),
  ];
  for (const { card, title } of cards) {
    const edit = card.getByRole("button", { name: /bearbeiten/ });
    await expectIconButton(edit);
    await expectNoOverlap(title, edit, `${what}: title and edit button`);
    const [c, e] = [await box(card), await box(edit)];
    expect(e.x + e.width, `${what}: button inside card`).toBeLessThanOrEqual(
      c.x + c.width + 1,
    );
    if (card === head) continue;
    const lineHeight = await title.evaluate((el) =>
      parseFloat(getComputedStyle(el).lineHeight),
    );
    expect(
      (await box(title)).height,
      `${what}: card title on one line`,
    ).toBeLessThanOrEqual(lineHeight * 1.5);
  }
}

/** Quantity, name and status of a row and badge and text of a step do not cover each other. */
async function expectRowsFit(page: Page, what: string): Promise<void> {
  for (const row of await rows(page).all()) {
    const r = await box(row);
    const parts = await row.locator(".quantity, .ingredient-name, .mark").all();
    for (let i = 0; i < parts.length; i++) {
      const b = await box(parts[i]);
      expect(b.x, `${what}: inside the row`).toBeGreaterThanOrEqual(r.x - 1);
      expect(b.x + b.width, `${what}: inside the row`).toBeLessThanOrEqual(
        r.x + r.width + 1,
      );
      for (let j = i + 1; j < parts.length; j++)
        await expectNoOverlap(parts[i], parts[j], `${what}: ingredient row`);
    }
  }
  for (const step of await steps(page).all())
    await expectNoOverlap(
      step.locator(".step-number"),
      step.locator(".step-text"),
      `${what}: step`,
    );
}

/** Lines of each quantity and the words in it that are spread over more than one line. */
async function quantityLines(page: Page) {
  return rows(page)
    .locator(".quantity")
    .evaluateAll((els) =>
      els.map((el) => {
        const node = el.firstChild as Text;
        const broken: string[] = [];
        for (const match of node.data.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, match.index!);
          range.setEnd(node, match.index! + match[0].length);
          const tops = new Set(
            [...range.getClientRects()].map((r) => Math.round(r.top)),
          );
          if (tops.size > 1) broken.push(match[0]);
        }
        const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
        return {
          broken,
          lines: Math.round(el.getBoundingClientRect().height / lineHeight),
        };
      }),
    );
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test("shows what is missing and the numbered steps; sections open in place", async ({
  page,
}) => {
  await prepare(page);
  const head = page.locator("[data-testid='recipe-head']");
  await expect(head.getByRole("heading", { level: 1 })).toHaveText(
    "Paprikareis",
  );
  await expect(head.getByText("2 fehlen", { exact: true })).toBeVisible();
  // No data for servings and minutes: no chips.
  await expect(head.getByText(/Portion|Min\./)).toHaveCount(0);

  const ingredients = page.getByRole("region", { name: "Zutaten" });
  await expect(
    ingredients.getByText("2 Zutaten fehlen", { exact: true }),
  ).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  const reis = rows(page).filter({ hasText: "Reis" });
  await expect(reis.getByText("✓", { exact: true })).toBeVisible();
  const ei = rows(page).filter({
    has: page.getByText("Ei", { exact: true }),
  });
  await expect(ei.getByText("fehlt", { exact: true })).toBeVisible();

  // Trimmed, no empty steps.
  await expect(steps(page).locator(".step-text")).toHaveText([
    /^Reis kochen\.$/,
    /^Paprika schneiden\.$/,
    /^Alles mischen\.$/,
  ]);
  await expect(steps(page).locator(".step-number")).toHaveText(["1", "2", "3"]);
  await expectNoAxeViolations(page);

  // Editing opens the section in place, no navigation (#241 step 2).
  const url = page.url();
  for (const name of ["Zutaten", "Zubereitung"]) {
    const card = page.getByRole("region", { name });
    await card.getByRole("button", { name: `${name} bearbeiten` }).click();
    await expect(card.getByRole("button", { name: "Speichern" })).toBeVisible();
    await expect(page).toHaveURL(url);
  }
});

test("head card: everything at hand shows 'alles da', no missing pill", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await createRecipe(page, "Reisbrei", [["Reis", "100 g"]]);
  const head = page.locator("[data-testid='recipe-head']");
  await expect(head.getByText("alles da")).toBeVisible();
  await expect(page.getByText(/Zutaten? fehlen?/)).toHaveCount(0);
  await expect(page.locator(".mark-missing")).toHaveCount(0);
  await expect(rows(page).getByText("✓", { exact: true })).toHaveCount(1);
});

test("English: texts come from the language file", async ({ page }) => {
  await prepare(page);
  await chooseLanguage(page, "English");
  await expect(
    page.getByRole("heading", { name: "Ingredients", level: 2 }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Preparation", level: 2 }),
  ).toBeVisible();
  await expect(
    page.getByText("2 ingredients missing", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .locator("[data-testid='recipe-head']")
      .getByText("2 missing", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("missing", { exact: true })).toHaveCount(2);
  for (const name of ["Edit recipe", "Edit ingredients", "Edit preparation"]) {
    await expectIconButton(page.getByRole("button", { name }));
  }
  await expectNoAxeViolations(page);
});

// Quantities with a unit word ("2 Packungen"): the unit never breaks inside the word.
const UNIT_QUANTITIES: [string, string][] = [
  ["Apfel", "2 Packungen"],
  ["Honig", "1 Bund"],
  ["Butter", "250 ml"],
  ["Zimt", "1 Prise"],
  ["Walnuss", "3 Stk."],
  ["Reis", ""],
];

test("layout at 320, 360 and 1280 px: no overlap, no side scroll, targets >= 44 px, quantities whole", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  const long = await createRecipe(
    page,
    "Donaudampfschifffahrtskapitänsmütze".repeat(2).slice(0, 60),
    [
      ["Reis", "x".repeat(30)],
      ["Ei", "2 Stück"],
      ["Paprika", "1 EL"],
    ],
    "Ein sehr langer Schritt ".repeat(12),
  );
  const units = await createRecipe(
    page,
    "Vanillekipferl",
    UNIT_QUANTITIES,
    "Backen.",
  );

  for (const width of [320, 360, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    for (const [path, count] of [
      [long, 3],
      [units, UNIT_QUANTITIES.length],
    ] as const) {
      await page.goto(path);
      await expect(rows(page).locator(".mark")).toHaveCount(count);
      const what = `${width}px ${path === long ? "long texts" : "unit words"}`;
      await expectNoSideScroll(page, what);
      await expectCardHeads(page, what);
      await expectRowsFit(page, what);
      for (const target of await page
        .locator("main a:visible, main button:visible")
        .all()) {
        expect((await box(target)).height, what).toBeGreaterThanOrEqual(
          MIN_TARGET_PX,
        );
      }
    }

    // Still on the recipe with unit words.
    for (const q of await quantityLines(page)) {
      expect(q.broken, `${width}px: words broken in a quantity`).toEqual([]);
      expect(q.lines, `${width}px: quantity lines`).toBe(1);
    }
    // Without a quantity the row shows no dash and its name stays in the column.
    await expect(rows(page).filter({ hasText: "Reis" })).not.toContainText("–");
    const names = await rows(page)
      .locator(".ingredient-name")
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().x));
    for (const x of names)
      expect(x, `${width}px: names in one column`).toBeCloseTo(names[0], 0);
  }
});

test("320px at 200 % text: words stay whole, no overlap, no side scroll", async ({
  page,
}) => {
  const paprikareis = await prepare(page);
  const units = await createRecipe(
    page,
    "Vanillekipferl",
    UNIT_QUANTITIES,
    "Backen.",
  );
  await page.setViewportSize({ width: 320, height: 740 });
  const open = async (path: string, count: number) => {
    await page.goto(path);
    await expect(rows(page).locator(".mark")).toHaveCount(count);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
  };
  const lines = (target: Locator) =>
    target.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
        .size;
    });

  await open(paprikareis, 3);
  await expectNoSideScroll(page, "Paprikareis");
  await expectCardHeads(page, "Paprikareis");
  await expectRowsFit(page, "Paprikareis");
  expect(await lines(page.locator("h1")), "title on one line").toBe(1);
  for (const part of [".ingredient-name", ".quantity"]) {
    for (const el of await rows(page).locator(part).all())
      expect(await lines(el), `${part} on one line`).toBe(1);
  }

  await open(units, UNIT_QUANTITIES.length);
  await expectNoSideScroll(page, "unit words");
  for (const q of await quantityLines(page)) {
    expect(q.broken, "words broken in a quantity").toEqual([]);
    expect(q.lines, "quantity lines").toBeLessThanOrEqual(2);
  }
});

type Rgba = [number, number, number, number];
function parseColor(value: string): Rgba {
  const m = value.match(/[\d.]+/g)!.map(Number);
  return [m[0], m[1], m[2], m[3] ?? 1];
}
function luminance([r, g, b]: Rgba): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// axe does not check the contrast of icons (WCAG 1.4.11).
test("the pencil icons have a contrast of at least 3:1", async ({ page }) => {
  await prepare(page);
  for (const name of ["Zutaten bearbeiten", "Zubereitung bearbeiten"]) {
    const style = await page.getByRole("button", { name }).evaluate((el) => {
      const c = getComputedStyle(el);
      return { background: c.backgroundColor, color: c.color };
    });
    const bg = parseColor(style.background);
    // Transparent: the white card shows through.
    const fill: Rgba = bg[3] === 0 ? [255, 255, 255, 1] : bg;
    expect(
      contrast(parseColor(style.color), fill),
      `${name}: icon contrast`,
    ).toBeGreaterThanOrEqual(3);
  }
});
