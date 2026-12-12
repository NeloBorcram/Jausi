import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { chooseLanguage, register, uniqueEmail } from "./helpers";
import de from "../src/i18n/locales/de.json" with { type: "json" };
import en from "../src/i18n/locales/en.json" with { type: "json" };

// Follow-up of #197: a suggestion found through a synonym shows "Topfen · Quark".
// The API names the synonym in matchedSynonym; the name stays in the text colour, the hint is muted.
// Assumption: the hint "· Quark" is one element inside the option (separator and synonym together).

const TEXT = "rgb(48, 33, 61)"; // --text
const MUTED = "rgb(100, 91, 104)"; // --text-muted

async function openPantry(page: Page, language: "de" | "en" = "de") {
  await register(page, uniqueEmail());
  if (language === "en") await chooseLanguage(page, "English");
  return page.getByRole("combobox", {
    name: (language === "en" ? en : de).ingredients.label,
  });
}

function hintOf(option: Locator): Locator {
  return option.getByText(/^\s*·\s/);
}

function rgb(color: string): [number, number, number] {
  const m = color.match(/\d+(\.\d+)?/g)!.map(Number);
  return [m[0]!, m[1]!, m[2]!];
}

function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = rgb(c).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Text that is really visible: text nodes whose range is larger than a visually hidden 1 px box. */
async function visibleText(option: Locator): Promise<string> {
  return option.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let text = "";
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) text += n.textContent;
    }
    return text.replace(/\s+/g, " ").trim();
  });
}

async function noSideScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const list = document.querySelector('[role="listbox"]');
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      list: list ? list.scrollWidth - list.clientWidth : 0,
      right: list ? list.getBoundingClientRect().right - window.innerWidth : 0,
    };
  });
  expect(overflow.page, "page scrolls sideways").toBeLessThanOrEqual(0);
  expect(overflow.list, "list scrolls sideways").toBeLessThanOrEqual(0);
  expect(overflow.right, "list leaves the viewport").toBeLessThanOrEqual(0);
}

test("a synonym hit shows the catalog name and the synonym, German", async ({
  page,
}) => {
  const input = await openPantry(page);
  await input.fill("Quark");
  const option = page.getByRole("option", {
    name: "Topfen, auch Quark",
    exact: true,
  });
  await expect(option).toBeVisible();
  await expect(option).toHaveCount(1);

  // Visible: "Topfen · Quark", with a middle dot and no additional words.
  expect(await visibleText(option)).toBe("Topfen · Quark");
  expect(await visibleText(option)).not.toMatch(/auch|also|via|\(|\)|…/);
  const hint = hintOf(option);
  await expect(hint).toHaveCount(1);
  await expect(hint).toHaveText(/^\s*·\s+Quark\s*$/);

  // Colours: name in the text colour, hint muted, same size, no italics.
  expect(await option.evaluate((el) => getComputedStyle(el).color)).toBe(TEXT);
  const style = await hint.evaluate((el) => {
    const s = getComputedStyle(el);
    const o = getComputedStyle(el.closest('[role="option"]')!);
    return {
      color: s.color,
      size: s.fontSize,
      font: s.fontStyle,
      base: o.fontSize,
    };
  });
  expect(style.color).toBe(MUTED);
  expect(style.size).toBe(style.base);
  expect(style.size).toBe("16px");
  expect(style.font).not.toBe("italic");
  const background = await option
    .locator("xpath=ancestor::ul[1]")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(contrast(style.color, background)).toBeGreaterThanOrEqual(4.5);

  // Not a second entry, nothing added to the live region.
  await expect(page.getByRole("option")).toHaveCount(1);
  await expect(page.locator(".ingredient-hint")).toHaveText("");
});

test("the hint keeps 4.5:1 in the highlighted state too", async ({ page }) => {
  const input = await openPantry(page);
  await input.fill("Quark");
  const option = page.getByRole("option", { name: "Topfen, auch Quark" });
  await expect(option).toBeVisible();
  await input.press("ArrowDown");
  await expect(option).toHaveAttribute("aria-selected", "true");
  const { color, background } = await hintOf(option).evaluate((el) => ({
    color: getComputedStyle(el).color,
    background: getComputedStyle(el.closest('[role="option"]')!)
      .backgroundColor,
  }));
  expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5);
  // Mouse hover highlights the same way.
  await input.press("Escape");
});

test("the hint names the synonym, not the typed text", async ({ page }) => {
  const input = await openPantry(page);
  await input.fill("Erdä");
  // Name hit: Erdäpfel is the catalog name, so no hint.
  await expect(
    page.getByRole("option", { name: "Erdäpfel", exact: true }),
  ).toBeVisible();
  await input.fill("Kartoffeln");
  const option = page.getByRole("option", {
    name: "Erdäpfel, auch Kartoffeln",
    exact: true,
  });
  await expect(option).toBeVisible();
  expect(await visibleText(option)).toBe("Erdäpfel · Kartoffeln");
  await input.fill("Bet");
  await expect(
    page.getByRole("option", {
      name: "Rote Rüben, auch Rote Bete",
      exact: true,
    }),
  ).toBeVisible();
});

test("English: the hint follows the language", async ({ page }) => {
  const input = await openPantry(page, "en");
  await input.fill("Eggplant");
  const option = page.getByRole("option", {
    name: "Aubergine, also Eggplant",
    exact: true,
  });
  await expect(option).toBeVisible();
  expect(await visibleText(option)).toBe("Aubergine · Eggplant");
  expect(await visibleText(option)).not.toMatch(/auch|also/);
  expect(
    await hintOf(option).evaluate((el) => getComputedStyle(el).color),
  ).toBe(MUTED);

  await input.fill("Heavy");
  await expect(
    page.getByRole("option", {
      name: "Whipping cream, also Heavy cream",
      exact: true,
    }),
  ).toBeVisible();

  // "Quark" is the English catalog name of Topfen: a name hit, no hint.
  await input.fill("Quark");
  const quark = page.getByRole("option", { name: "Quark", exact: true });
  await expect(quark).toBeVisible();
  expect(await visibleText(quark)).toBe("Quark");
});

test("name hits and an empty field look as before", async ({ page }) => {
  const input = await openPantry(page);
  await input.fill("Topfen");
  const topfen = page.getByRole("option", { name: "Topfen", exact: true });
  await expect(topfen).toBeVisible();
  expect(await visibleText(topfen)).toBe("Topfen");
  await expect(hintOf(topfen)).toHaveCount(0);

  await input.fill("Kartoff");
  const options = page.getByRole("option");
  await expect(options.filter({ hasText: "Süßkartoffel" })).toHaveCount(1);
  // The synonym "Kartoffeln" of Erdäpfel starts with the text: hint "· Kartoffeln" there only.
  await expect(
    page.getByRole("option", { name: "Süßkartoffel", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("· Kartoffeln")).toHaveCount(1);

  await input.fill("");
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("an answer without the field shows no hint and no error", async ({
  page,
}) => {
  // Same as an offline copy that did not store matchedSynonym.
  const input = await openPantry(page);
  await page.route("**/api/ingredients?*", async (route) => {
    const response = await route.fetch();
    const items = (await response.json()) as Record<string, unknown>[];
    for (const item of items) delete item.matchedSynonym;
    await route.fulfill({ response, json: items });
  });
  await input.fill("Quark");
  const option = page.getByRole("option", { name: "Topfen", exact: true });
  await expect(option).toBeVisible();
  expect(await visibleText(option)).toBe("Topfen");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.locator(".ingredient-hint")).toHaveText("");
});

test("offline: no hint appears and nothing breaks", async ({
  page,
  context,
}) => {
  // Offline the pantry is read-only: the ingredient field cannot be used, so no text can be
  // typed and no suggestion with a hint can be asked for. What counts: no hint, no new error.
  await openPantry(page);
  await context.setOffline(true);
  await expect(page.getByText("Offline").first()).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: de.ingredients.label }),
  ).toHaveCount(0);
  await expect(page.locator(".synonym-hint")).toHaveCount(0);
  await expect(page.getByText(/auch Quark|· Quark/)).toHaveCount(0);
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("choosing takes over only the catalog name", async ({ page }) => {
  const input = await openPantry(page);
  await input.fill("Quark");
  await page.getByRole("option", { name: "Topfen, auch Quark" }).click();
  const list = page
    .getByRole("group", { name: de.pantry.list })
    .getByRole("listitem");
  await expect(list).toHaveText([/^\s*Topfen\s*(?!.*Quark)/]);
  await expect(list).not.toContainText("Quark");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(input).not.toHaveValue(/Quark/);
  await expect(page.locator(".ingredient-hint")).toContainText("Topfen");
  await expect(page.locator(".ingredient-hint")).not.toContainText("Quark");
});

test("keyboard works as before", async ({ page }) => {
  const input = await openPantry(page);
  await input.fill("Quark");
  await expect(page.getByRole("option")).toHaveCount(1);
  await input.press("ArrowDown");
  await expect(input).toHaveAttribute("aria-activedescendant", /option/);
  await input.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await input.press("ArrowDown");
  await expect(
    page.getByRole("option", { name: "Topfen, auch Quark" }),
  ).toBeVisible();
  await input.press("Enter");
  await expect(
    page.getByRole("group", { name: de.pantry.list }).getByRole("listitem"),
  ).toHaveText([/Topfen/]);
});

for (const [language, text, name] of [
  ["de", "Quark", "Topfen, auch Quark"],
  ["en", "Eggplant", "Aubergine, also Eggplant"],
  ["de", "Hack", "Faschiertes, auch Hack"],
] as const) {
  for (const width of [320, 390, 1280]) {
    test(`layout ${language} ${text} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 720 });
      const input = await openPantry(page, language);
      await input.fill(text);
      const option = page.getByRole("option", { name, exact: true });
      await expect(option).toBeVisible();
      const box = (await option.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      await noSideScroll(page);
      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .withRules(["label-content-name-mismatch"])
        .analyze();
      expect(axe.violations).toEqual([]);
    });
  }
}

for (const [language, text, name] of [
  ["de", "Schlagsahne", "Schlagobers, auch Schlagsahne"],
  ["en", "Heavy", "Whipping cream, also Heavy cream"],
] as const) {
  test(`${language}: with 200 % text at 320 px the hint wraps below the name as a whole`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    const input = await openPantry(page, language);
    await page.evaluate(
      () => (document.documentElement.style.fontSize = "200%"),
    );
    await input.fill(text);
    const option = page.getByRole("option", { name, exact: true });
    await expect(option).toBeVisible();
    const hint = hintOf(option);
    const [o, h] = await Promise.all([
      option.boundingBox(),
      hint.boundingBox(),
    ]);
    const lines = await hint.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set(
        Array.from(range.getClientRects(), (r) => Math.round(r.top)),
      ).size;
    });
    // One piece: the whole hint sits on one line under the name, indented like the name.
    expect(lines, "hint broken inside").toBe(1);
    const nameRight = await option.evaluate((el) => {
      const range = document.createRange();
      range.setStart(el.firstChild!, 0);
      range.setEnd(el.firstChild!, 1);
      return range.getBoundingClientRect();
    });
    expect(h!.y).toBeGreaterThanOrEqual(nameRight.bottom - 1);
    expect(Math.abs(h!.x - nameRight.left)).toBeLessThanOrEqual(1);
    expect(h!.y + h!.height).toBeLessThanOrEqual(o!.y + o!.height + 1);
    expect(o!.height).toBeGreaterThanOrEqual(44);
    expect(await visibleText(option)).not.toContain("…");
    await noSideScroll(page);
    // Neighbouring options do not overlap.
    const boxes = await page
      .getByRole("option")
      .evaluateAll((els) =>
        els.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.bottom]),
      );
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i]![0]).toBeGreaterThanOrEqual(boxes[i - 1]![1] - 1);
    }
  });
}
