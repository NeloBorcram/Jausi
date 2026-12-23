import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail, createRecipe } from "./helpers";

// The four main pages (pantry, archive, recipe, account) at phone and desktop width: no side
// scroll, contrast, readable text (NFR-10), and the offline hint inside the page (#172).

const LONG_NAME =
  "Ofengemüse mit Kartoffeln, Karotten und Kräuterquark vom Blech";
const SHORT_NAME = "Eierreis";
const PAGES = ["/pantry", "/recipes", "recipe", "/account"] as const;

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

/** Running text and list text in main below 16 px; chips and headings do not count. */
async function textBelow16(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(
      document.querySelector("main")!,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement!;
      if (
        !node.textContent!.trim() ||
        el.closest(".badge, .hero-card__chip, .missing-line, h1, h2, h3")
      )
        continue;
      if (!el.checkVisibility() || el.closest("[aria-hidden='true']")) continue;
      if (!el.closest("p, li, dd, dt, label, td, th, .secondary")) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 16)
        found.push(`${size}px "${node.textContent!.trim().slice(0, 30)}"`);
    }
    return found;
  });
}

test("no side scroll and enough contrast at 320, 360 and 1280 px, text >= 16 px on a desktop", async ({
  page,
}) => {
  const recipe = await prepare(page);
  for (const width of [320, 360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const target of PAGES) {
      await open(page, target, recipe);
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, `${target} at ${width} px`).toBeLessThanOrEqual(0);
      if (width === 320) continue; // same colours as at 360 px
      expect(
        await contrastViolations(page),
        `${target} at ${width} px`,
      ).toEqual([]);
      if (width === 1280)
        expect(await textBelow16(page), `${target}: small text`).toEqual([]);
    }
  }
});

test("offline: one hint with enough contrast on all four pages", async ({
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
    await expect(hint.locator("svg")).toHaveAttribute("aria-hidden", "true");
    expect(await contrastViolations(page), `${target} offline`).toEqual([]);
  }
});
