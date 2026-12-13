import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

/*
 * Style B base (#172, part 1): background, cards, offline hint, missing chip, desktop readability.
 * Checks without pixel comparison. Contract for the implementation:
 * - Card surfaces: every element with class `surface` (one per page at least on pantry, recipe page
 *   and account) and every archive card `.cards > .card` stands out from the page background:
 *   own background colour different from the body, or a visible border, or a box shadow.
 * - Offline hint: element with class `offline-hint` inside `main`, text starts with "Offline:",
 *   contains exactly one `svg[data-icon="cloud-off"][aria-hidden="true"]`. Shown on pantry,
 *   archive, recipe page and account while offline. Not `role="note"` (that is the header popover).
 * - Missing chip: `.badge` in an archive card stays right of the title `.card-link`, on the line
 *   where the title starts; a long title wraps below/left of it (320 to 1280 px).
 * - Readability at 1280 px: running text and list text in `main` at least 16 px, `h1` at least
 *   1.5 times the body text. Chips (`.badge`) are excluded.
 */

const LONG_NAME =
  "Ofengemüse mit Kartoffeln, Karotten und Kräuterquark vom Blech";
const SHORT_NAME = "Eierreis";
const PAGES = ["/pantry", "/recipes", "recipe", "/account"] as const;

async function createRecipe(
  page: Page,
  name: string,
  ingredients: string[],
): Promise<string> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  for (const ingredient of ingredients) await addIngredient(page, ingredient);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** Registers and fills pantry (Reis) and archive (one long, one short recipe, both missing Ei). */
async function prepare(page: Page): Promise<string> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(
    page
      .getByRole("group", { name: "Zutaten im Vorrat" })
      .getByRole("listitem"),
  ).toHaveCount(1);
  const recipe = await createRecipe(page, LONG_NAME, ["Reis", "Ei"]);
  await createRecipe(page, SHORT_NAME, ["Reis", "Ei"]);
  return recipe;
}

async function open(page: Page, target: string, recipe: string): Promise<void> {
  await page.goto(target === "recipe" ? recipe : target);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  if (target === "/recipes") {
    await expect(page.locator(".cards > .card .badge")).toHaveCount(2);
  }
}

/** Visits every page online once and waits for the service worker, then goes offline. */
async function goOffline(
  page: Page,
  context: BrowserContext,
  recipe: string,
): Promise<void> {
  for (const target of PAGES) await open(page, target, recipe);
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (await page.evaluate(() => navigator.serviceWorker.controller === null)) {
    await page.reload();
  }
  await expect
    .poll(() =>
      page.evaluate(() => navigator.serviceWorker.controller !== null),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
}

async function contrastViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withRules(["color-contrast"])
    .analyze();
  return violations.flatMap((v) =>
    v.nodes.map((n) => `${n.target.join(" ")}: ${n.failureSummary ?? ""}`),
  );
}

test.describe("missing chip stays right of the title start", () => {
  for (const width of [320, 375, 768, 1280]) {
    test(`at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const recipe = await prepare(page);
      await open(page, "/recipes", recipe);
      for (const name of [LONG_NAME, SHORT_NAME]) {
        const card = page.locator(".cards > .card").filter({ hasText: name });
        const geometry = await card.evaluate((el) => {
          const link = el.querySelector(".card-link")!;
          const range = document.createRange();
          range.selectNodeContents(link);
          const lines = [...range.getClientRects()].filter((r) => r.width > 1);
          const first = lines[0]!;
          const chip = el.querySelector(".badge")!.getBoundingClientRect();
          const box = el.getBoundingClientRect();
          return {
            firstLine: {
              top: first.top,
              bottom: first.bottom,
              right: first.right,
            },
            chip: {
              top: chip.top,
              bottom: chip.bottom,
              left: chip.left,
              right: chip.right,
            },
            cardRight: box.right,
          };
        });
        const { firstLine, chip, cardRight } = geometry;
        const chipMiddle = (chip.top + chip.bottom) / 2;
        expect(
          chipMiddle,
          `${name}: chip on first title line`,
        ).toBeGreaterThanOrEqual(firstLine.top - 2);
        expect(
          chipMiddle,
          `${name}: chip on first title line`,
        ).toBeLessThanOrEqual(firstLine.bottom + 2);
        expect(
          chip.left,
          `${name}: chip right of the title`,
        ).toBeGreaterThanOrEqual(firstLine.right);
        expect(
          cardRight - chip.right,
          `${name}: chip at the right edge`,
        ).toBeLessThanOrEqual(32);
      }
    });
  }
});

test("no horizontal scrolling from 320 to 1440 px on all four pages", async ({
  page,
}) => {
  const recipe = await prepare(page);
  for (const width of [320, 375, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const target of PAGES) {
      await open(page, target, recipe);
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, `${target} at ${width} px`).toBeLessThanOrEqual(0);
    }
  }
});

test("cards stand out from the page background", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const recipe = await prepare(page);
  for (const target of PAGES) {
    await open(page, target, recipe);
    const selector =
      target === "/recipes"
        ? ".cards > .card"
        : target === "/account"
          ? "main .card, main .account-head"
          : "main .surface";
    const cards = page.locator(selector);
    expect(
      await cards.count(),
      `${target}: cards (${selector})`,
    ).toBeGreaterThan(0);
    const results = await cards.evaluateAll((els) => {
      const body = getComputedStyle(document.body).backgroundColor;
      return els.map((el) => {
        const s = getComputedStyle(el);
        const ownBackground =
          s.backgroundColor !== "rgba(0, 0, 0, 0)" &&
          s.backgroundColor !== body;
        const border = ["top", "right", "bottom", "left"].some(
          (side) =>
            parseFloat(s.getPropertyValue(`border-${side}-width`)) >= 1 &&
            s.getPropertyValue(`border-${side}-style`) !== "none" &&
            s.getPropertyValue(`border-${side}-color`) !== "rgba(0, 0, 0, 0)",
        );
        const shadow = s.boxShadow !== "none";
        return ownBackground || border || shadow;
      });
    });
    expect(results, `${target}: every card delimited`).not.toContain(false);
  }
});

test("readable text at 1280 px: body and list text >= 16 px, clear h1", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const recipe = await prepare(page);
  for (const target of PAGES) {
    await open(page, target, recipe);
    const small = await page.evaluate(() => {
      const found: string[] = [];
      const walker = document.createTreeWalker(
        document.querySelector("main")!,
        NodeFilter.SHOW_TEXT,
      );
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement!;
        if (!node.textContent!.trim() || el.closest(".badge, h1, h2, h3"))
          continue;
        if (!el.checkVisibility() || el.closest("[aria-hidden='true']"))
          continue;
        if (!el.closest("p, li, dd, dt, label, td, th, .secondary")) continue;
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (size < 16)
          found.push(`${size}px "${node.textContent!.trim().slice(0, 30)}"`);
      }
      return found;
    });
    expect(small, `${target}: text below 16 px`).toEqual([]);
    const ratio = await page.evaluate(
      () =>
        parseFloat(
          getComputedStyle(document.querySelector("main h1")!).fontSize,
        ) / parseFloat(getComputedStyle(document.body).fontSize),
    );
    expect(ratio, `${target}: h1 size relative to body`).toBeGreaterThanOrEqual(
      1.5,
    );
  }
});

test("color contrast (axe) online on all four pages at 1280 and 360 px", async ({
  page,
}) => {
  const recipe = await prepare(page);
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const target of PAGES) {
      await open(page, target, recipe);
      expect(
        await contrastViolations(page),
        `${target} at ${width} px`,
      ).toEqual([]);
    }
  }
});

test("offline: designed hint with cloud icon and contrast on all four pages", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const recipe = await prepare(page);
  await goOffline(page, context, recipe);
  for (const target of PAGES) {
    await open(page, target, recipe);
    const hint = page.locator("main .offline-hint");
    await expect(hint, `${target}: one offline hint`).toHaveCount(1);
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(/^\s*Offline:/);
    await expect(hint).not.toHaveAttribute("role", "note");
    const icon = hint.locator('svg[data-icon="cloud-off"]');
    await expect(icon).toHaveCount(1);
    await expect(icon).toHaveAttribute("aria-hidden", "true");
    await expect(icon).toBeVisible();
    expect(await contrastViolations(page), `${target} offline`).toEqual([]);
  }
});
