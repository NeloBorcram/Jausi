import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Header rule (13.12.): the carrot logo icon is always visible, also on pages with a back
// button. Back chip left, logo next to it, language button and avatar right. The word mark
// "Jausi" shows only from 400 px. Header stays one line, 61 px high, nothing overlaps.

const WIDTHS = [320, 360, 390, 480, 1280];
const HEADER_HEIGHT = 61;

async function createRecipe(page: Page): Promise<string> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Logoreis");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Logoreis", level: 1 }),
  ).toBeVisible();
  return new URL(page.url()).pathname;
}

type R = { x: number; y: number; w: number; h: number };

test("logo icon visible, no overlap, same height, targets >= 44 px", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await register(page, uniqueEmail());
  const detail = await createRecipe(page);
  const paths: [string, boolean][] = [
    ["/pantry", false],
    ["/recipes", false],
    [detail, true],
    ["/recipes/new", true],
    ["/account", false],
    ["/account/avatar", true],
  ];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 720 });
    for (const [path, hasBack] of paths) {
      await page.goto(path);
      const what = `${width} ${path}`;
      const header = page.getByRole("banner");
      await expect(header.locator(".brand img"), `${what}: icon`).toBeVisible();
      const m = await header.evaluate((h) => {
        const r = (e: Element | null): R | null => {
          if (!e) return null;
          const b = e.getBoundingClientRect();
          if (b.width < 2 || b.height < 2) return null;
          return { x: b.x, y: b.y, w: b.width, h: b.height };
        };
        const word = h.querySelector(".brand-name");
        const wordVisible =
          !!word &&
          getComputedStyle(word).display !== "none" &&
          getComputedStyle(word).visibility !== "hidden" &&
          !!r(word);
        return {
          header: r(h),
          back: r(h.querySelector(".header-back")),
          logo: r(h.querySelector(".brand")),
          icon: r(h.querySelector(".brand img")),
          lang: r(
            [...h.querySelectorAll("button")].find((b) =>
              /^(DE|EN)/.test(b.textContent?.trim() ?? ""),
            ) ?? null,
          ),
          avatar: r(
            h.querySelector(
              'a[aria-label="Konto"], button[aria-label="Konto-Menü"]',
            ),
          ),
          wordVisible,
          scroll: document.documentElement.scrollWidth > window.innerWidth,
        };
      });
      expect(m.scroll, `${what}: horizontal scroll`).toBe(false);
      expect(Math.round(m.header!.h), `${what}: height`).toBe(HEADER_HEIGHT);
      expect(m.wordVisible, `${what}: word mark`).toBe(width >= 400);
      const parts: [string, R | null][] = [
        ["back", m.back],
        ["logo", m.logo],
        ["lang", m.lang],
        ["avatar", m.avatar],
      ];
      if (hasBack) expect(m.back, `${what}: back chip`).not.toBeNull();
      for (const [n, b] of parts) {
        if (!b) continue;
        expect(b.h, `${what}: ${n} height`).toBeGreaterThanOrEqual(44);
        expect(b.w, `${what}: ${n} width`).toBeGreaterThanOrEqual(44);
        expect(b.x, `${what}: ${n} left`).toBeGreaterThanOrEqual(0);
        expect(b.x + b.w, `${what}: ${n} right`).toBeLessThanOrEqual(width);
      }
      const present = parts.filter(([, b]) => b) as [string, R][];
      for (let i = 0; i < present.length; i++) {
        for (let j = i + 1; j < present.length; j++) {
          const [na, a] = present[i];
          const [nb, b] = present[j];
          const overlap = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5;
          expect(overlap, `${what}: ${na} overlaps ${nb}`).toBe(false);
        }
      }
      if (m.back && m.logo) {
        expect(
          m.back.x + m.back.w,
          `${what}: back left of logo`,
        ).toBeLessThanOrEqual(m.logo.x + 0.5);
      }
      if (width === 320 && path === detail) {
        expect(
          Math.abs(m.back!.w - 91),
          "back chip about 91 px",
        ).toBeLessThanOrEqual(6);
      }
    }
  }
});
