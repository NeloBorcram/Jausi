import { expect, test, type Locator, type Page } from "@playwright/test";
import { chooseLanguage, register, uniqueEmail } from "./helpers";

// #174 UX corrections: the picker does not move between online and offline, the reserve
// for the offline hint is no larger than needed, and the avatar sizes follow the spec.

type Lang = "de" | "en";
const LANGS: Lang[] = ["de", "en"];
const WIDTHS = [320, 360, 390, 480, 768, 1280];

const H1 = { de: "Avatar ändern", en: "Change avatar" };
const GROUP = { de: "Dein Avatar", en: "Your avatar" };
const HINT = {
  de: "Offline: Avatar ändern ist gerade nicht möglich.",
  en: "Offline: Changing your avatar isn’t possible right now.",
};
const MENU = { de: "Konto-Menü", en: "Account menu" };

async function pickerReady(page: Page, lang: Lang) {
  await page.goto("/account/avatar");
  // The language chosen earlier is kept across reloads.
  await expect(
    page
      .getByRole("group", { name: GROUP.de })
      .or(page.getByRole("group", { name: GROUP.en })),
  ).toBeVisible();
  const current = (await page.locator("html").getAttribute("lang")) as Lang;
  if (current !== lang) {
    await chooseLanguage(page, lang === "en" ? "English" : "Deutsch");
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
  }
  await expect(page.getByRole("group", { name: GROUP[lang] })).toBeVisible();
}

function grid(page: Page): Locator {
  return page.locator(".avatar-page .grid");
}

function heading(page: Page): Locator {
  return page.locator(".avatar-page h1");
}

async function setOffline(page: Page, offline: boolean) {
  await page.context().setOffline(offline);
  const hint = page.getByText(HINT.de).or(page.getByText(HINT.en));
  if (offline) await expect(hint).toBeVisible();
  else await expect(hint).toHaveCount(0);
}

async function positions(page: Page) {
  const g = (await grid(page).boundingBox())!;
  const h = (await heading(page).boundingBox())!;
  return { gridY: g.y, h1Y: h.y, h1Bottom: h.y + h.height };
}

/** Height of the visible offline hint (all its lines) for a language at the current width. */
async function hintHeight(page: Page, lang: Lang): Promise<number> {
  await setOffline(page, true);
  const hint = page.getByText(HINT[lang]);
  const box = (await hint.locator("xpath=ancestor::p[1]").boundingBox())!;
  await setOffline(page, false);
  return box.height;
}

for (const width of WIDTHS) {
  test.describe(`picker at ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const lang of LANGS) {
      test(`A: heading and grid do not move online <-> offline (${lang})`, async ({
        page,
      }) => {
        await register(page, uniqueEmail());
        await pickerReady(page, lang);
        const online = await positions(page);

        await setOffline(page, true);
        const offline = await positions(page);
        await setOffline(page, false);
        const back = await positions(page);

        expect(offline.h1Y, "heading offline").toBe(online.h1Y);
        expect(offline.gridY, "grid offline").toBe(online.gridY);
        expect(back.gridY, "grid back online").toBe(online.gridY);
      });
    }

    test("B: online the free space above the grid is at most the longest hint plus 16 px", async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      const heights: Record<Lang, number> = { de: 0, en: 0 };
      for (const lang of LANGS) {
        await pickerReady(page, lang);
        heights[lang] = await hintHeight(page, lang);
      }
      const longest = Math.max(heights.de, heights.en);
      if (width >= 768) {
        // One line at these widths, in both languages.
        const line = await page.evaluate(() =>
          parseFloat(getComputedStyle(document.body).lineHeight),
        );
        expect(longest, `hint height ${JSON.stringify(heights)}`).toBeLessThan(
          line * 2,
        );
      }
      for (const lang of LANGS) {
        await pickerReady(page, lang);
        const p = await positions(page);
        const gap = p.gridY - p.h1Bottom;
        expect(
          gap,
          `gap h1 -> grid online (${lang}), hint heights ${JSON.stringify(heights)}`,
        ).toBeLessThanOrEqual(longest + 16);
      }
    });
  });
}

test.describe("avatar sizes", () => {
  for (const width of [320, 1280]) {
    test(`account head 80-96 px, menu head 40 px, header circle 44 px at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await register(page, uniqueEmail());
      await page.goto("/account/avatar");
      await page
        .getByRole("group", { name: GROUP.de })
        .getByRole("radio", { name: "Käsi", exact: true })
        .check();
      await expect(
        page.getByRole("status").filter({ hasText: "Avatar gespeichert" }),
      ).toBeVisible();
      await page.goto("/account");

      const head = page.locator(".account-head .account-avatar");
      const headImg = head.locator("img");
      await expect(headImg).toBeVisible();
      for (const el of [head, headImg]) {
        const b = (await el.boundingBox())!;
        expect.soft(b.width, "account head width").toBeGreaterThanOrEqual(80);
        expect.soft(b.width, "account head width").toBeLessThanOrEqual(96);
        expect.soft(b.height, "account head height").toBeGreaterThanOrEqual(80);
        expect.soft(b.height, "account head height").toBeLessThanOrEqual(96);
      }

      const button = page
        .getByRole("banner")
        .getByRole("button", { name: MENU.de, exact: true });
      const outer = (await button.boundingBox())!;
      expect.soft(outer.width).toBe(44);
      const circle = (await button.locator(".account-avatar").boundingBox())!;
      expect.soft(circle.width, "header circle").toBeCloseTo(44, 0);
      expect.soft(circle.height, "header circle").toBeCloseTo(44, 0);
      // The picture inside is left open, but never larger than the circle.
      const img = button.locator(".account-avatar img");
      if ((await img.count()) > 0) {
        const pic = (await img.boundingBox())!;
        expect.soft(pic.width, "header picture").toBeLessThanOrEqual(44);
        expect.soft(pic.height, "header picture").toBeLessThanOrEqual(44);
      }

      await button.click();
      const menuHead = page.locator(".account-menu-head .account-avatar");
      await expect(menuHead).toBeVisible();
      for (const el of [menuHead, menuHead.locator("img")]) {
        const b = (await el.boundingBox())!;
        expect.soft(b.width, "menu head width").toBeCloseTo(40, 0);
        expect.soft(b.height, "menu head height").toBeCloseTo(40, 0);
      }
    });
  }
});
