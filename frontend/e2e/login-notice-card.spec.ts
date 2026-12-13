import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  openAccountPage,
  PASSWORD,
  register,
  startAccountDeletion,
  uniqueEmail,
  chooseLanguage,
} from "./helpers";

// The status line on /login (signed out, account deleted) is a card of the brand style:
// as wide as the sign-in card, between the welcome block and the card, with a violet icon tile.

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 800 },
  { width: 360, height: 740 },
  { width: 320, height: 640 },
];

const EXPIRED = {
  de: "Du wurdest abgemeldet, bitte melde dich neu an.",
  en: "You were signed out. Please sign in again.",
};

function hintOf(page: Page, text: string): Locator {
  return page.locator(".auth-notice").filter({ hasText: text });
}

function tileOf(hint: Locator): Locator {
  return hint.locator("svg[aria-hidden='true']").locator("xpath=..");
}

async function noHorizontalScroll(page: Page) {
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(scroll, "scrollWidth").toBeLessThanOrEqual(inner);
}

function channels(css: string): number[] {
  const m = css.match(/rgba?\(([^)]+)\)/);
  return m ? m[1].split(/[ ,/]+/).map(Number) : [0, 0, 0, 0];
}

function luminance(rgb: number[]): number {
  const [r, g, b] = rgb.slice(0, 3).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Width, centring, position and look of the card; the same for every hint of this class. */
async function expectCard(page: Page, hint: Locator, where: string) {
  await expect(hint).toBeVisible();
  const box = (await hint.boundingBox())!;
  const card = (await page.locator("main form.auth-card").boundingBox())!;
  const subtitle = (await page.locator(".auth-subtitle").boundingBox())!;
  expect(box.width, `width ${where}`).toBeCloseTo(card.width, 0);
  expect(Math.abs(box.x - card.x), `left edge ${where}`).toBeLessThanOrEqual(1);
  const vp = page.viewportSize()!;
  expect(
    Math.abs(box.x - (vp.width - (box.x + box.width))),
    `left and right margin ${where}`,
  ).toBeLessThanOrEqual(1.5);
  expect(box.y, `below subtitle ${where}`).toBeGreaterThanOrEqual(
    subtitle.y + subtitle.height,
  );
  const above = card.y - (box.y + box.height);
  expect(Math.abs(above - 14), `gap to card ${where}`).toBeLessThanOrEqual(2);
  const below = box.y - (subtitle.y + subtitle.height);
  expect(Math.abs(below - 16), `gap to subtitle ${where}`).toBeLessThanOrEqual(
    2,
  );

  const s = await hint.evaluate((el) => {
    const c = getComputedStyle(el);
    return {
      radius: c.borderTopLeftRadius,
      border: c.borderTopWidth,
      image: c.backgroundImage,
      color: c.backgroundColor,
      shadow: c.boxShadow,
      size: c.fontSize,
      weight: c.fontWeight,
      textColor: c.color,
      role: el.getAttribute("role"),
    };
  });
  expect(s.radius, `radius ${where}`).toBe("16px");
  expect(s.border, `border ${where}`).toBe("1px");
  expect(s.image, `gradient ${where}`).toContain("linear-gradient");
  expect(s.shadow, `shadow ${where}`).not.toBe("none");
  expect(s.role).toBe("status");

  const tile = tileOf(hint);
  await expect(tile, `icon tile ${where}`).toHaveCount(1);
  const t = (await tile.boundingBox())!;
  expect(Math.abs(t.width - 40), `tile width ${where}`).toBeLessThanOrEqual(1);
  expect(Math.abs(t.height - 40), `tile height ${where}`).toBeLessThanOrEqual(
    1,
  );
  const tileLook = await tile.evaluate((el) => {
    const c = getComputedStyle(el);
    const svg = el.querySelector("svg")!;
    return {
      bg: c.backgroundColor,
      stroke: getComputedStyle(svg).stroke,
      fill: getComputedStyle(svg).fill,
      svgColor: getComputedStyle(svg).color,
    };
  });
  expect(tileLook.bg, `tile colour ${where}`).toBe("rgb(107, 76, 154)");
  expect(
    [tileLook.stroke, tileLook.fill, tileLook.svgColor],
    `icon is white ${where}`,
  ).toContain("rgb(255, 255, 255)");
}

/** Text of the card: size, weight, colour and contrast. */
async function expectText(hint: Locator) {
  const s = await hint.evaluate((el) => {
    const c = getComputedStyle(el);
    return {
      size: c.fontSize,
      weight: c.fontWeight,
      color: c.color,
      bg: c.backgroundImage,
    };
  });
  expect(s.size).toBe("16px");
  expect(s.weight).toBe("600");
  expect(s.color).toBe("rgb(74, 50, 112)");
  const stops = s.bg.match(/rgba?\([^)]+\)/g) ?? [];
  expect(stops.length, "gradient stops").toBeGreaterThanOrEqual(2);
  for (const stop of stops) {
    expect(
      contrast(channels(s.color), channels(stop)),
      `contrast on ${stop}`,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

for (const viewport of VIEWPORTS) {
  test(`signed-out hint is a card as wide as the sign-in card at ${viewport.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/login?expired=1");
    const hint = hintOf(page, EXPIRED.de);
    await expectCard(page, hint, `at ${viewport.width} px`);
    await expectText(hint);
    await expect(page.locator(".auth-notice")).toHaveCount(1);
    await noHorizontalScroll(page);
  });
}

test("signed-out hint card in English keeps the text", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/login?expired=1");
  await chooseLanguage(page, "English");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const hint = hintOf(page, EXPIRED.en);
  await expectCard(page, hint, "in English");
  await expectText(hint);
  await expect(page.locator(".auth-notice")).toHaveCount(1);
});

test("the notice after deleting the account is the same card", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await register(page, uniqueEmail());
  await openAccountPage(page);
  await startAccountDeletion(page);
  await page.getByLabel("Passwort zur Bestätigung eingeben").fill(PASSWORD);
  await page.getByRole("button", { name: "Weiter" }).click();
  await page
    .getByRole("button", { name: "Ja, Konto endgültig löschen" })
    .click();
  await expect(page).toHaveURL(/\/login/);
  const hint = hintOf(page, "Dein Konto wurde gelöscht.");
  await expectCard(page, hint, "for the notice");
  await expectText(hint);
  await expect(page.locator(".auth-notice")).toHaveCount(1);
});

test("at 320 px and 200 % text the card keeps its tile and wraps between words", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/login?expired=1");
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const hint = hintOf(page, EXPIRED.de);
  await expect(hint).toBeVisible();
  await noHorizontalScroll(page);
  const tile = (await tileOf(hint).boundingBox())!;
  expect(Math.abs(tile.width - 40), "tile width").toBeLessThanOrEqual(1);
  expect(Math.abs(tile.height - 40), "tile height").toBeLessThanOrEqual(1);
  const wrap = await hint.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let outside = false;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) {
        if (r.left < box.left - 1 || r.right > box.right + 1) outside = true;
      }
    }
    const c = getComputedStyle(el);
    return {
      outside,
      overflowWrap: c.overflowWrap,
      wordBreak: c.wordBreak,
      overflows: el.scrollWidth > el.clientWidth + 1,
    };
  });
  expect(wrap.outside, "text inside the card").toBe(false);
  expect(wrap.overflows, "card overflows").toBe(false);
  expect(["anywhere", "break-word"]).not.toContain(wrap.overflowWrap);
  expect(wrap.wordBreak).not.toBe("break-all");
});

test("the card has no serious accessibility violations", async ({ page }) => {
  await page.goto("/login?expired=1");
  await expect(hintOf(page, EXPIRED.de)).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});
