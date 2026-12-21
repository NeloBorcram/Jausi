import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";

// Issue #241 step 1: the recipe page as three cards (head, ingredients, preparation).
// Editing opens the section in place (step 2); deleting stays at the bottom.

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

/** Edit buttons are quiet icon buttons: 44x44 px, pencil svg, named only by aria-label. */
async function expectIconButton(edit: Locator): Promise<void> {
  await expect(edit).toBeVisible();
  const b = await box(edit);
  expect(b.width, "icon button width").toBeGreaterThanOrEqual(MIN_TARGET_PX);
  expect(b.height, "icon button height").toBeGreaterThanOrEqual(MIN_TARGET_PX);
  expect(b.width, "icon button is square").toBeCloseTo(b.height, 0);
  await expect(edit.locator("svg[aria-hidden='true']")).toHaveCount(1);
  await expect(edit).toHaveText("");
  await expect(edit).toHaveAttribute("aria-label", /(bearbeiten|Edit )/);
}

test("order: head card, ingredients, preparation, delete at the bottom", async ({
  page,
}) => {
  await prepare(page);
  const h1 = await box(page.getByRole("heading", { level: 1 }));
  const ingredients = await box(
    page.getByRole("heading", { name: "Zutaten", level: 2 }),
  );
  const preparation = await box(
    page.getByRole("heading", { name: "Zubereitung", level: 2 }),
  );
  const remove = await box(page.getByRole("button", { name: "Löschen" }));
  expect(h1.y).toBeLessThan(ingredients.y);
  expect(ingredients.y).toBeLessThan(preparation.y);
  expect(preparation.y).toBeLessThan(remove.y);
});

test("head card: name white on a violet gradient, 16 px radius, status pill, no mascot", async ({
  page,
}) => {
  await prepare(page);
  const head = page.locator("[data-testid='recipe-head']");
  await expect(head).toBeVisible();
  await expect(head.getByRole("heading", { level: 1 })).toHaveText(
    "Paprikareis",
  );
  const style = await head.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      image: s.backgroundImage,
      radius: s.borderTopLeftRadius,
      color: getComputedStyle(el.querySelector("h1")!).color,
    };
  });
  expect(style.image).toContain("gradient");
  expect(style.radius).toBe("16px");
  expect(style.color).toBe("rgb(255, 255, 255)");
  await expect(head.getByText("2 fehlen", { exact: true })).toBeVisible();
  // No data for servings and minutes: no chips.
  await expect(head.getByText(/Portion|Min\./)).toHaveCount(0);

  // No mascot on the recipe page: the head card has no image at all.
  await expect(head.locator("img, figure, .recipe-figure")).toHaveCount(0);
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

test("ingredients card: header with icon, title and icon button, pill, rows", async ({
  page,
}) => {
  await prepare(page);
  const card = page.getByRole("region", { name: "Zutaten" });
  await expect(card.locator("svg[aria-hidden='true']").first()).toBeVisible();
  await expect(
    card.getByText("2 Zutaten fehlen", { exact: true }),
  ).toBeVisible();

  const edit = card.getByRole("button", { name: "Zutaten bearbeiten" });
  await expectIconButton(edit);
  const title = await box(card.getByRole("heading", { name: "Zutaten" }));
  expect((await box(edit)).x, "edit right of the title").toBeGreaterThan(
    title.x + title.width,
  );

  await expect(rows(page)).toHaveCount(3);
  const quantities = await rows(page)
    .locator(".quantity")
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return {
          x: r.x,
          w: r.width,
          weight: Number(s.fontWeight),
          color: s.color,
        };
      }),
    );
  expect(quantities).toHaveLength(3);
  for (const q of quantities) {
    expect(q.x, "quantity column starts at the same x").toBeCloseTo(
      quantities[0].x,
      0,
    );
    expect(q.w, "fixed column width").toBeCloseTo(quantities[0].w, 0);
    expect(q.weight).toBeGreaterThanOrEqual(700);
    expect(q.color, "violet, not body text").not.toBe("rgb(0, 0, 0)");
  }
  const nameBoxes = await rows(page)
    .locator(".ingredient-name")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().x));
  for (const x of nameBoxes)
    expect(x).toBeGreaterThanOrEqual(quantities[0].x + quantities[0].w - 1);

  const reis = rows(page).filter({ hasText: "Reis" });
  await expect(reis.getByText("✓", { exact: true })).toBeVisible();
  const ei = rows(page).filter({
    has: page.getByText("Ei", { exact: true }),
  });
  await expect(ei.getByText("fehlt", { exact: true })).toBeVisible();
  const bg = (row: Locator) =>
    row.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg(ei), "missing row tinted").not.toBe("rgba(0, 0, 0, 0)");
  expect(await bg(reis), "present row plain").toBe("rgba(0, 0, 0, 0)");

  // Editing opens the section in place, no navigation (#241 step 2).
  const url = page.url();
  await edit.click();
  await expect(page).toHaveURL(url);
  await expect(card.getByRole("button", { name: "Speichern" })).toBeVisible();
});

test("preparation card: numbered steps with round 32 px badges, trimmed, no empty steps", async ({
  page,
}) => {
  await prepare(page);
  const card = page.getByRole("region", { name: "Zubereitung" });
  await expect(steps(page)).toHaveText([
    /Reis kochen\./,
    /Paprika schneiden\./,
    /Alles mischen\./,
  ]);
  const badges = steps(page).locator(".step-number");
  await expect(badges).toHaveText(["1", "2", "3"]);
  for (let i = 0; i < 3; i++) {
    const badge = badges.nth(i);
    const b = await box(badge);
    expect(b.width).toBeCloseTo(32, 0);
    expect(b.height).toBeCloseTo(32, 0);
    expect(
      await badge.evaluate((el) => getComputedStyle(el).borderTopLeftRadius),
    ).toMatch(/^(50%|16px|999px|9999px)$/);
  }
  const edit = card.getByRole("button", { name: "Zubereitung bearbeiten" });
  await expectIconButton(edit);
  // Editing opens the section in place, no navigation (#241 step 2).
  const url = page.url();
  await edit.click();
  await expect(page).toHaveURL(url);
  await expect(card.getByRole("button", { name: "Speichern" })).toBeVisible();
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
});

for (const width of [320, 360, 390]) {
  test(`layout at ${width}px: no overlap, no side scroll, targets >= 44 px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    await register(page, uniqueEmail());
    await addIngredient(page, "Reis");
    await createRecipe(
      page,
      "Donaudampfschifffahrtskapitänsmütze".repeat(2).slice(0, 60),
      [
        ["Reis", "x".repeat(30)],
        ["Ei", "2 Stück"],
        ["Paprika", "1 EL"],
      ],
      "Ein sehr langer Schritt ".repeat(12),
    );
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, "page width").toBeLessThanOrEqual(client);

    for (const row of await rows(page).all()) {
      const parts = [".quantity", ".ingredient-name", ".mark"];
      const boxes = [];
      for (const part of parts) boxes.push(await box(row.locator(part)));
      const r = await box(row);
      for (const b of boxes) {
        expect(b.x).toBeGreaterThanOrEqual(r.x - 1);
        expect(b.x + b.width).toBeLessThanOrEqual(r.x + r.width + 1);
      }
      for (let i = 1; i < boxes.length; i++) {
        expect(boxes[i].x, "no overlap in the row").toBeGreaterThanOrEqual(
          boxes[i - 1].x + boxes[i - 1].width - 1,
        );
      }
    }
    for (const badge of await page.locator(".step-number").all()) {
      const b = await box(badge);
      const text = await box(badge.locator("xpath=following-sibling::*[1]"));
      expect(text.x, "step text right of its badge").toBeGreaterThanOrEqual(
        b.x + b.width - 1,
      );
    }
    for (const target of await page
      .locator("main a:visible, main button:visible")
      .all()) {
      expect((await box(target)).height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    }
  });
}

for (const language of ["Deutsch", "English"] as const) {
  test(`axe finds nothing on the recipe page (${language})`, async ({
    page,
  }) => {
    await prepare(page);
    if (language === "English") await chooseLanguage(page, "English");
    await expect(page.locator("ol.steps > li").first()).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
}

// Card titles stay on one line and nothing overlaps, also with 200 % text (button wraps below).
for (const [width, zoom] of [
  [320, 1],
  [360, 1],
  [390, 1],
  [400, 1],
  [320, 2],
] as const) {
  test(`card head at ${width}px, text ${zoom * 100} %: one-line title, no overlap`, async ({
    page,
  }) => {
    await prepare(page);
    await page.setViewportSize({ width, height: 740 });
    await page.evaluate(
      (percent) => {
        document.documentElement.style.fontSize = percent;
      },
      `${zoom * 100}%`,
    );
    expect(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).fontSize,
      ),
      "text size applied",
    ).toBe(`${16 * zoom}px`);
    for (const name of ["Zutaten", "Zubereitung"]) {
      const card = page.getByRole("region", { name });
      const title = card.getByRole("heading", { name, level: 2 });
      const edit = card.getByRole("button", { name: /bearbeiten/ });
      const t = await box(title);
      const e = await box(edit);
      const lineHeight = await title.evaluate((el) =>
        parseFloat(getComputedStyle(el).lineHeight),
      );
      expect(t.height, `${name} on one line`).toBeLessThanOrEqual(
        lineHeight * 1.5,
      );
      const sideBySide = e.y < t.y + t.height;
      if (sideBySide) {
        expect(e.x, "button right of title").toBeGreaterThanOrEqual(
          t.x + t.width - 1,
        );
      } else {
        expect(e.y, "button below title").toBeGreaterThanOrEqual(
          t.y + t.height - 1,
        );
      }
      const c = await box(card);
      expect(e.x + e.width, "button inside card").toBeLessThanOrEqual(
        c.x + c.width + 1,
      );
    }
    // Names keep room to read: at least a few characters wide, never one letter per line.
    for (const name of await page.locator(".ingredient-name").all()) {
      expect((await box(name)).width, "ingredient name width").toBeGreaterThan(
        1.5 * 16 * zoom,
      );
    }
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll).toBeLessThanOrEqual(client);
  });
}

// 320 px with 200 % text: stacked ingredient rows, no word broken, round badges.
test("320px at 200 % text: stacked rows, no broken words, round badges, no overlap", async ({
  page,
}) => {
  await prepare(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const lines = (target: Locator) =>
    target.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
        .size;
    });
  expect(await lines(page.locator("h1")), "title on one line").toBe(1);
  for (const part of [".ingredient-name", ".quantity"]) {
    for (const el of await rows(page).locator(part).all())
      expect(await lines(el), `${part} on one line`).toBe(1);
  }
  for (const row of await rows(page).all()) {
    const q = await box(row.locator(".quantity"));
    const n = await box(row.locator(".ingredient-name"));
    const m = await box(row.locator(".mark"));
    expect(q.y, "quantity below the name").toBeGreaterThanOrEqual(
      n.y + n.height - 1,
    );
    expect(m.x, "status right of the name").toBeGreaterThanOrEqual(
      n.x + n.width - 1,
    );
  }
  for (const badge of await page.locator(".step-number").all()) {
    const b = await box(badge);
    expect(b.width).toBeCloseTo(32, 0);
    expect(b.height).toBeCloseTo(32, 0);
    expect(
      await badge.evaluate((el) => getComputedStyle(el).borderTopLeftRadius),
    ).toBe("50%");
  }
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, "no side scroll").toBeLessThanOrEqual(client);
});

// Quantities with a unit word ("2 Packungen"): the unit never breaks inside the word, the
// row stays as low as needed and the names stand in one column.
const UNIT_QUANTITIES: [string, string][] = [
  ["Apfel", "2 Packungen"],
  ["Honig", "1 Bund"],
  ["Butter", "250 ml"],
  ["Zimt", "1 Prise"],
  ["Walnuss", "3 Stk."],
];
for (const [width, zoom] of [
  [320, 1],
  [360, 1],
  [1280, 1],
  [320, 2],
] as const) {
  test(`quantities keep their words whole at ${width}px, text ${zoom * 100} %`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await register(page, uniqueEmail());
    await createRecipe(page, "Vanillekipferl", UNIT_QUANTITIES, "Backen.");
    await page.evaluate(
      (percent) => {
        document.documentElement.style.fontSize = percent;
      },
      `${zoom * 100}%`,
    );
    const words = await rows(page)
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
    for (const w of words) {
      expect(w.broken, "no word broken inside the quantity").toEqual([]);
      expect(w.lines, "quantity lines").toBeLessThanOrEqual(zoom > 1 ? 2 : 1);
    }
    if (zoom === 1) {
      const names = await rows(page)
        .locator(".ingredient-name")
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().x));
      for (const x of names)
        expect(x, "names in one column").toBeCloseTo(names[0], 0);
      for (const row of await rows(page).all())
        expect(
          (await box(row)).height,
          "row not higher than needed",
        ).toBeLessThan(60);
    }
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, "no side scroll").toBeLessThanOrEqual(client);
  });
}

// The head card keeps its edit button as an icon and shows no mascot at every width.
for (const [width, zoom] of [
  [1280, 1],
  [360, 1],
  [320, 1],
  [320, 2],
] as const) {
  test(`head card at ${width}px, text ${zoom * 100} %: icon edit button, no mascot, no side scroll`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    await prepare(page);
    await page.evaluate(
      (percent) => {
        document.documentElement.style.fontSize = percent;
      },
      `${zoom * 100}%`,
    );
    const head = page.locator("[data-testid='recipe-head']");
    await expect(head.locator("img, figure, .recipe-figure")).toHaveCount(0);
    const edit = head.getByRole("button", { name: "Rezept bearbeiten" });
    await expectIconButton(edit);
    const h = await box(head);
    const e = await box(edit);
    expect(e.x + e.width, "button inside head card").toBeLessThanOrEqual(
      h.x + h.width + 1,
    );
    const title = await box(head.getByRole("heading", { level: 1 }));
    const sideBySide = e.y < title.y + title.height;
    if (sideBySide) {
      expect(
        title.x + title.width,
        "title does not run under the button",
      ).toBeLessThanOrEqual(e.x + 1);
    }
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, "no side scroll").toBeLessThanOrEqual(client);
  });
}

test("the edit buttons show no visible label 'Bearbeiten'", async ({
  page,
}) => {
  await prepare(page);
  await expect(page.getByText("Bearbeiten", { exact: true })).toHaveCount(0);
});

// The three pencil buttons line up on the right edge (cards are equally wide).
for (const width of [1280, 360, 320]) {
  test(`pencil buttons align on the right edge at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    await prepare(page);
    const items = [
      {
        card: page.locator("[data-testid='recipe-head']"),
        name: "Rezept bearbeiten",
      },
      {
        card: page.getByRole("region", { name: "Zutaten" }),
        name: "Zutaten bearbeiten",
      },
      {
        card: page.getByRole("region", { name: "Zubereitung" }),
        name: "Zubereitung bearbeiten",
      },
    ];
    const gaps: number[] = [];
    const rights: number[] = [];
    const cardWidths: number[] = [];
    for (const { card, name } of items) {
      const c = await box(card);
      const b = await box(card.getByRole("button", { name }));
      gaps.push(c.x + c.width - (b.x + b.width));
      rights.push(b.x + b.width);
      cardWidths.push(c.width);
    }
    for (let i = 1; i < 3; i++) {
      expect(cardWidths[i], "cards equally wide").toBeCloseTo(cardWidths[0], 0);
      expect(
        Math.abs(gaps[i] - gaps[0]),
        `gap to card edge ${gaps.join("/")}`,
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(rights[i] - rights[0]),
        `right edge ${rights.join("/")}`,
      ).toBeLessThanOrEqual(1);
    }
  });
}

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

test("pencil buttons on the white cards are subtle: light fill, violet icon, contrast >= 3:1", async ({
  page,
}) => {
  await prepare(page);
  const lightest = luminance([246, 241, 250, 1]); // #f6f1fa
  for (const [region, name] of [
    ["Zutaten", "Zutaten bearbeiten"],
    ["Zubereitung", "Zubereitung bearbeiten"],
  ]) {
    const edit = page
      .getByRole("region", { name: region })
      .getByRole("button", { name });
    const s = await edit.evaluate((el) => {
      const c = getComputedStyle(el);
      return {
        background: c.backgroundColor,
        color: c.color,
        border: c.borderTopWidth,
      };
    });
    const bg = parseColor(s.background);
    const fill: Rgba = bg[3] === 0 ? [255, 255, 255, 1] : bg;
    expect(
      bg[3] === 0 ? parseFloat(s.border) : 1,
      `${name}: a transparent fill needs a border`,
    ).toBeGreaterThan(0);
    expect(
      luminance(fill),
      `${name}: fill at least as light as #f6f1fa`,
    ).toBeGreaterThanOrEqual(lightest - 0.0005);
    expect(s.color, `${name}: icon colour`).toBe("rgb(107, 76, 154)");
    expect(
      contrast(parseColor(s.color), fill),
      `${name}: icon contrast`,
    ).toBeGreaterThanOrEqual(3);
    const b = await box(edit);
    expect(b.width).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    expect(b.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
  }
});
