import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { chooseLanguage } from "./helpers";
import {
  GLANCE,
  GLANCE_TITLE,
  hero,
  legalMarkdown,
  legalParts,
  PAGES,
  sections,
  STAND,
} from "./legal-helpers";

// /privacy and /imprint (US-31): the whole legal text is on the page in both languages, one
// section per heading. Privacy uses an accordion below 800 px; imprint is one document.
// Links to them: legal-links.spec.ts.

const H1 = {
  "/privacy": { de: "Datenschutzerklärung", en: "Privacy policy" },
  "/imprint": { de: "Impressum", en: "Imprint" },
} as const;

async function open(page: Page, path: string, lang: "de" | "en", width = 360) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(path);
  if (lang === "en") await chooseLanguage(page, "English");
  await expect(page.locator(".legal-page")).toHaveCount(1);
  if (path === "/privacy") {
    await expect(hero(page)).toHaveCount(1);
    await expect(hero(page).locator(".legal-medallion img")).toHaveCount(1);
  } else {
    await expect(page.locator(".legal-imprint-document")).toHaveCount(1);
    await expect(hero(page)).toHaveCount(0);
    await expect(
      page.locator(
        ".legal-page details, .legal-page .legal-icon, .legal-medallion",
      ),
    ).toHaveCount(0);
  }
}

for (const { path, kind } of PAGES) {
  test(`${path}: the whole legal text, date and headings in German and English`, async ({
    page,
  }) => {
    for (const lang of ["de", "en"] as const) {
      await open(page, path, lang);
      const h1 = page.getByRole("heading", { level: 1 });
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveText(H1[path][lang]);
      await expect(page.locator(".legal-stand")).toHaveCount(1);
      await expect(page.locator(".legal-page .legal-stand")).toHaveText(
        STAND[kind][lang],
      );

      const { headings, texts } = legalParts(legalMarkdown(kind, lang));
      const blocks =
        kind === "privacy"
          ? sections(page)
          : page.locator(".legal-imprint-section");
      const shown = await blocks
        .locator("h2")
        .evaluateAll((els) => els.map((el) => el.textContent!.trim()));
      expect(shown).toEqual(headings);
      const dom = (await page.evaluate(() => document.body.textContent ?? ""))
        .replace(/\s+/g, " ")
        .trim();
      for (const t of texts) {
        // The "Stand" line is rendered separately in the header.
        if (/^(Stand|As of):/.test(t)) continue;
        expect(dom, t.slice(0, 60)).toContain(t);
      }
      if (kind === "imprint") {
        await expect(blocks).toHaveCount(headings.length);
        for (const block of await blocks.all()) {
          await expect(block.locator(".legal-body")).toBeVisible();
        }
        await expect(
          page.locator(
            ".legal-imprint-document a[href='mailto:contact@jausi.at']",
          ),
        ).toBeVisible();
        await expect(
          page.locator(
            ".legal-imprint-document a[href='https://app.jausi.at/privacy']",
          ),
        ).toBeVisible();
      }

      // The summary "at a glance" belongs to the privacy page only.
      const glance = page.locator(".legal-glance");
      await expect(glance).toHaveCount(kind === "privacy" ? 1 : 0);
      if (kind === "privacy") {
        await expect(glance.getByRole("heading", { level: 2 })).toHaveText(
          GLANCE_TITLE[lang],
        );
        for (const row of GLANCE[lang]) await expect(glance).toContainText(row);
      }
    }
  });

  test(`${path}: layout at 320, 360 and 1280 px with all sections open, no side scroll with 200 % text`, async ({
    page,
  }) => {
    for (const width of [320, 360, 1280]) {
      const where = `at ${width} px`;
      await open(page, path, "de", width);
      const blocks =
        kind === "privacy"
          ? sections(page)
          : page.locator(".legal-imprint-section");
      const n = await blocks.count();
      expect(n).toBe(legalParts(legalMarkdown(kind, "de")).headings.length);
      for (let i = 0; i < n; i++) {
        if (kind === "privacy") {
          const summary = blocks.nth(i).locator("summary");
          const box = (await summary.boundingBox())!;
          expect(box.height, `summary ${i} ${where}`).toBeGreaterThanOrEqual(
            44,
          );
          if (width < 800 && i > 0) await summary.click();
        }
        await expect(blocks.nth(i).locator(".legal-body")).toBeVisible();
      }
      const m = await page.evaluate(() => {
        const h1 = document.querySelector(".legal-page h1")!;
        const boxes = [
          ...document.querySelectorAll(
            ".legal-stand, .legal-glance, details.legal-section, .legal-imprint-section",
          ),
        ].map((el) => el.getBoundingClientRect());
        return {
          overflow:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
          h1Lines:
            h1.getBoundingClientRect().height /
            parseFloat(getComputedStyle(h1).fontSize),
          overlaps: boxes
            .slice(1)
            .filter((box, i) => box.top < boxes[i].bottom - 0.5).length,
          cutOff: [...document.querySelectorAll(".legal-page h2, .legal-body")]
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => el.textContent!.trim().slice(0, 40)),
        };
      });
      expect(m.overflow, `side scroll ${where}`).toBeLessThanOrEqual(0);
      // One line: smaller type instead of splitting the word "Datenschutzerklärung".
      expect(m.h1Lines, `h1 lines ${where}`).toBeLessThan(1.3);
      expect(m.overlaps, `overlapping cards ${where}`).toBe(0);
      expect(m.cutOff, `cut off ${where}`).toEqual([]);
    }

    // 640 px: a window of 1280 px at 200 % zoom.
    await open(page, path, "de", 640);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
      "side scroll at 640 px and 200 % text",
    ).toBeLessThanOrEqual(0);
  });

  test(`${path}: axe finds no violations in German and English`, async ({
    page,
  }) => {
    for (const [lang, width] of [
      ["de", 360],
      ["de", 1280],
      ["en", 360],
    ] as const) {
      await open(page, path, lang, width);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(
        violations.map((v) => `${v.id}: ${v.help}`),
        `${lang} at ${width} px`,
      ).toEqual([]);
    }
  });
}

// axe cannot judge text on a gradient.
test("text keeps 4.5:1 on the hero gradient where it sits", async ({
  page,
}) => {
  for (const { path, kind } of PAGES) {
    if (kind !== "privacy") continue;
    for (const width of [360, 1280]) {
      await open(page, path, "de", width);
      const worst = await hero(page).evaluate((el) => {
        const stops = [
          ...getComputedStyle(el).backgroundImage.matchAll(
            /rgb\((\d+), (\d+), (\d+)\)(?: ([\d.]+)%)?/g,
          ),
        ].map((m, i, all): [number, number[]] => [
          m[4] ? Number(m[4]) / 100 : i / (all.length - 1),
          [Number(m[1]), Number(m[2]), Number(m[3])],
        ]);
        const hr = el.getBoundingClientRect();
        const a = (135 * Math.PI) / 180;
        const L =
          Math.abs(hr.width * Math.sin(a)) + Math.abs(hr.height * Math.cos(a));
        const colorAt = (x: number, y: number) => {
          const t = Math.min(
            1,
            Math.max(
              0,
              ((x - hr.left - hr.width / 2) * Math.sin(a) -
                (y - hr.top - hr.height / 2) * Math.cos(a)) /
                L +
                0.5,
            ),
          );
          let i = 0;
          while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
          const [t0, c0] = stops[i];
          const [t1, c1] = stops[i + 1];
          const f = (t - t0) / (t1 - t0);
          return c0.map((v, k) => v + (c1[k] - v) * f);
        };
        const lum = (c: number[]) => {
          const [r, g, b] = c.map((v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        let min = 99;
        for (const sel of ["h1", ".legal-stand"]) {
          const t = el.querySelector(sel);
          if (!t) continue;
          const r = t.getBoundingClientRect();
          const text = lum(
            getComputedStyle(t).color.match(/\d+/g)!.slice(0, 3).map(Number),
          );
          for (const x of [r.left, r.right])
            for (const y of [r.top, r.bottom])
              min = Math.min(min, (text + 0.05) / (lum(colorAt(x, y)) + 0.05));
        }
        return min;
      });
      expect(worst, `${path} at ${width} px`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

// Only the privacy policy uses the accordion.
test("below 800 px: first section open, click, Enter and Space toggle, focus is visible", async ({
  page,
}) => {
  for (const width of [799, 360]) {
    await open(page, "/privacy", "de", width);
    const states = await sections(page).evaluateAll((els) =>
      els.map((e) => (e as HTMLDetailsElement).open),
    );
    expect(states.length).toBeGreaterThan(1);
    expect(states).toEqual(states.map((_, i) => i === 0));
  }
  const first = sections(page).first();
  await first.locator("summary").click();
  await expect(first).not.toHaveAttribute("open", "");

  const sec = sections(page).nth(1);
  const summary = sec.locator("summary");
  await summary.click();
  await expect(sec).toHaveAttribute("open", "");
  await expect(sec.locator(".legal-body")).toBeVisible();
  await summary.click();
  await expect(sec).not.toHaveAttribute("open", "");

  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(summary).toBeFocused();
  const ring = await summary.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      style: s.outlineStyle,
      width: parseFloat(s.outlineWidth),
      shadow: s.boxShadow,
    };
  });
  expect(
    (ring.style !== "none" && ring.width >= 2) || ring.shadow !== "none",
  ).toBe(true);
  for (const key of ["Enter", "Space"]) {
    await page.keyboard.press(key);
    await expect(sec).toHaveAttribute("open", "");
    await page.keyboard.press(key);
    await expect(sec).not.toHaveAttribute("open", "");
  }
});

test("from 800 px, also after widening the window, all sections are open and stay open", async ({
  page,
}) => {
  const expectAllOpen = async () => {
    const n = await sections(page).count();
    for (let i = 0; i < n; i++)
      await expect(sections(page).nth(i)).toHaveAttribute("open", "");
  };
  await open(page, "/privacy", "de", 360);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expectAllOpen();

  await open(page, "/privacy", "de", 800);
  await expectAllOpen();
  const sec = sections(page).nth(1);
  await sec.locator("summary").click();
  await expect(sec).toHaveAttribute("open", "");
  await sec.locator("summary").focus();
  for (const key of ["Enter", "Space"]) {
    await page.keyboard.press(key);
    await expect(sec).toHaveAttribute("open", "");
  }
  await expect(sec.locator(".legal-body")).toBeVisible();
});
