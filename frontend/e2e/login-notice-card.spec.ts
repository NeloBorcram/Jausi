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

// The status line on /login (signed out, account deleted) is a card between the welcome block
// and the sign-in card, lined up with it at every width.

const EXPIRED = {
  de: "Du wurdest abgemeldet, bitte melde dich neu an.",
  en: "You were signed out. Please sign in again.",
};

function hintOf(page: Page, text: string): Locator {
  return page.locator(".auth-notice").filter({ hasText: text });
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

/** One status line below the subtitle, above the sign-in card and as wide as that card. */
async function expectCard(page: Page, hint: Locator, where: string) {
  await expect(hint).toBeVisible();
  await expect(hint).toHaveAttribute("role", "status");
  await expect(page.locator(".auth-notice")).toHaveCount(1);
  const box = (await hint.boundingBox())!;
  const card = (await page.locator("main form.auth-card").boundingBox())!;
  const subtitle = (await page.locator(".auth-subtitle").boundingBox())!;
  expect(box.width, `width ${where}`).toBeCloseTo(card.width, 0);
  expect(Math.abs(box.x - card.x), `left edge ${where}`).toBeLessThanOrEqual(1);
  expect(box.y, `below subtitle ${where}`).toBeGreaterThanOrEqual(
    subtitle.y + subtitle.height,
  );
  expect(box.y + box.height, `above card ${where}`).toBeLessThanOrEqual(card.y);
  await noHorizontalScroll(page);
}

// On wide screens the hint once hung at the left edge of the column instead of on the card.
test("the signed-out hint lines up with the sign-in card at 320, 360 and 1280 px, also in English", async ({
  page,
}) => {
  await page.goto("/login?expired=1");
  for (const width of [320, 360, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await expectCard(page, hintOf(page, EXPIRED.de), `at ${width} px`);
  }
  await chooseLanguage(page, "English");
  await expect(hintOf(page, EXPIRED.en)).toBeVisible();
  await expect(page.locator(".auth-notice")).toHaveCount(1);
});

test("the notice after deleting the account is the same card, once", async ({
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
});

test("at 320 px and 200 % text the card holds its text and wraps between words", async ({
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

test("the hint has no axe violations and enough contrast on its gradient", async ({
  page,
}) => {
  await page.goto("/login?expired=1");
  const hint = hintOf(page, EXPIRED.de);
  await expect(hint).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // axe cannot judge text on a gradient.
  const s = await hint.evaluate((el) => {
    const c = getComputedStyle(el);
    return { color: c.color, bg: c.backgroundImage };
  });
  const stops = s.bg.match(/rgba?\([^)]+\)/g) ?? [];
  expect(stops.length, "gradient stops").toBeGreaterThanOrEqual(2);
  for (const stop of stops)
    expect(
      contrast(channels(s.color), channels(stop)),
      `contrast on ${stop}`,
    ).toBeGreaterThanOrEqual(4.5);
});
