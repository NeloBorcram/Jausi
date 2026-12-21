import { expect, test, type Page } from "@playwright/test";
import { addIngredient, openRegister, register, uniqueEmail } from "./helpers";

// Measurable layout criteria at the phone width of NFR-01 (360 x 740).
const MIN_TARGET_PX = 44;
const MIN_FONT_PX = 16;
const MIN_GAP_PX = 8;
const MIN_CONTRAST = 3;
const VIEWPORT_HEIGHT = 740;
const MAX_HEADER_SHARE = 0.2;

/** Runs in the browser and returns one message per violated criterion. */
async function measure(page: Page): Promise<string[]> {
  return page.evaluate(
    ({ minTarget, minFont, minGap, minContrast }) => {
      const problems: string[] = [];
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden";
      };
      const name = (el: Element) => {
        const label =
          el.getAttribute("aria-label") ??
          el.getAttribute("name") ??
          el.textContent?.trim().slice(0, 20) ??
          "";
        return `${el.tagName.toLowerCase()}[${label}]`;
      };

      // Colour helpers (WCAG relative luminance).
      const parse = (c: string): [number, number, number, number] => {
        const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 1];
        return [m[0], m[1], m[2], m[3] ?? 1];
      };
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const contrast = (a: number[], b: number[]) => {
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
      };
      const backdrop = (el: Element): number[] => {
        for (let e: Element | null = el; e; e = e.parentElement) {
          const c = parse(getComputedStyle(e).backgroundColor);
          if (c[3] > 0.99) return c;
        }
        return [255, 255, 255, 1];
      };

      const controls = [
        ...document.querySelectorAll(
          "main input, main select, main textarea, main button, main a.button, main a[class*='btn']",
        ),
      ].filter((el) => {
        if (!visible(el)) return false;
        const t = (el as HTMLInputElement).type;
        // The field inside the action bar is borderless: the 60 px pill is the field.
        if (el.matches("input") && el.closest(".action-bar")) return false;
        return !["hidden", "checkbox", "radio"].includes(t);
      });

      for (const el of controls) {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        if (r.height < minTarget)
          problems.push(`height ${name(el)} = ${r.height.toFixed(1)}px`);
        if (parseFloat(s.fontSize) < minFont)
          problems.push(`font-size ${name(el)} = ${s.fontSize}`);
        if (/^(input|select|textarea)$/i.test(el.tagName)) {
          const width = parseFloat(s.borderTopWidth);
          const ratio =
            width > 0 && s.borderTopStyle !== "none"
              ? contrast(parse(s.borderTopColor), backdrop(el.parentElement!))
              : 1;
          if (ratio < minContrast)
            problems.push(
              `border contrast ${name(el)} = ${ratio.toFixed(2)}:1 (border ${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor})`,
            );
        }
      }

      // Labels sit above their field.
      for (const el of controls) {
        if (!/^(input|select|textarea)$/i.test(el.tagName)) continue;
        for (const label of (el as HTMLInputElement).labels ?? []) {
          let bottom = label.getBoundingClientRect().bottom;
          if (label.contains(el)) {
            // Wrapping label: measure only its own text.
            const range = document.createRange();
            const text = [...label.childNodes].find(
              (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
            );
            if (!text) continue;
            range.selectNodeContents(text);
            bottom = range.getBoundingClientRect().bottom;
          }
          const top = el.getBoundingClientRect().top;
          if (bottom > top + 0.5)
            problems.push(
              `label ${name(label)} bottom ${bottom.toFixed(1)} > field top ${top.toFixed(1)} (${name(el)})`,
            );
        }
      }

      // Adjacent buttons keep a gap.
      const buttons = controls.filter(
        (el) => el.tagName === "BUTTON" || el.tagName === "A",
      );
      for (let i = 0; i < buttons.length; i++) {
        for (let j = i + 1; j < buttons.length; j++) {
          const a = buttons[i].getBoundingClientRect();
          const b = buttons[j].getBoundingClientRect();
          const dx = Math.max(a.left - b.right, b.left - a.right);
          const dy = Math.max(a.top - b.bottom, b.top - a.bottom);
          const gap = Math.max(dx, dy);
          if (gap < minGap && dx < 40 && dy < 40)
            problems.push(
              `gap ${name(buttons[i])} / ${name(buttons[j])} = ${gap.toFixed(1)}px`,
            );
        }
      }

      // Headings: no overflow, hyphenation instead of mid-word breaks.
      const doc = document.documentElement;
      if (doc.scrollWidth > doc.clientWidth)
        problems.push(
          `horizontal overflow ${doc.scrollWidth} > ${doc.clientWidth}`,
        );
      for (const h of document.querySelectorAll("h1")) {
        const s = getComputedStyle(h);
        if (h.getBoundingClientRect().right > doc.clientWidth)
          problems.push(`h1 overflows viewport`);
        const wrapsAtWords = ["normal", "break-word"].includes(s.overflowWrap);
        if (s.hyphens !== "auto" && !wrapsAtWords)
          problems.push(
            `h1 hyphens=${s.hyphens}, overflow-wrap=${s.overflowWrap}`,
          );
      }
      return problems;
    },
    {
      minTarget: MIN_TARGET_PX,
      minFont: MIN_FONT_PX,
      minGap: MIN_GAP_PX,
      minContrast: MIN_CONTRAST,
    },
  );
}

async function headerShare(page: Page): Promise<number> {
  const box = await page.locator("header.app-header").boundingBox();
  return (box?.height ?? Infinity) / VIEWPORT_HEIGHT;
}

test("logged-out header and footer together take at most 30% of the viewport", async ({
  page,
}) => {
  await page.goto("/login");
  const header = await page.locator("header.app-header").boundingBox();
  const footer = await page.locator("footer.app-footer").boundingBox();
  expect(
    (header!.height + footer!.height) / VIEWPORT_HEIGHT,
  ).toBeLessThanOrEqual(0.3);
});

test("login page meets the layout criteria", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  expect(await measure(page)).toEqual([]);
});

test("register page meets the layout criteria", async ({ page }) => {
  await openRegister(page);
  expect(await measure(page)).toEqual([]);
});

test("logged-out navigation fits in one compact row", async ({ page }) => {
  await page.goto("/login");
  expect(await headerShare(page)).toBeLessThanOrEqual(MAX_HEADER_SHARE);
});

test("pantry, recipe form and recipe detail meet the layout criteria", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(
    page.getByRole("button", { name: "Reis entfernen" }),
  ).toBeVisible();
  const pantry = await measure(page);
  const loggedInHeader = await headerShare(page);

  await page.goto("/recipes/new");
  await page
    .getByLabel("Name", { exact: true })
    .fill("Hühnerfrikasseeverfeinerungsvorschlag mit Reisbeilage");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await expect(
    page.getByRole("button", { name: "Reis entfernen" }),
  ).toBeVisible();
  const form = await measure(page);

  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Hühnerfrikassee",
  );
  const detail = await measure(page);

  expect.soft(pantry, "pantry").toEqual([]);
  expect.soft(form, "recipe form").toEqual([]);
  expect.soft(detail, "recipe detail").toEqual([]);
  expect
    .soft(loggedInHeader, "logged-in header share")
    .toBeLessThanOrEqual(MAX_HEADER_SHARE);
});
