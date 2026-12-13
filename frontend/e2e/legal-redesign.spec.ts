import { expect, test, type Page } from "@playwright/test";
import { chooseLanguage, headerBack, register, uniqueEmail } from "./helpers";
import {
  cards,
  GLANCE,
  GLANCE_TITLE,
  hero,
  legalMarkdown,
  legalParts,
  PAGES,
  sections,
  STAND,
  TILE_COLORS,
} from "./legal-helpers";

// Redesign of /privacy and /imprint (mockup 175): hero, glance card, one card per section,
// accordion below 800 px. The legal text itself stays unchanged.

const H1 = {
  "/privacy": { de: "Datenschutzerklärung", en: "Privacy policy" },
  "/imprint": { de: "Impressum", en: "Imprint" },
} as const;

async function open(page: Page, path: string, lang: "de" | "en", width = 360) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(path);
  if (lang === "en") await chooseLanguage(page, "English");
  await expect(hero(page)).toHaveCount(1);
}

for (const { path, kind } of PAGES) {
  for (const lang of ["de", "en"] as const) {
    test.describe(`${path} ${lang}`, () => {
      test("hero is full width under the header with white h1 on the gradient", async ({
        page,
      }) => {
        for (const width of [360, 1280]) {
          await open(page, path, lang, width);
          const h = await hero(page).evaluate((el) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            const header = document
              .querySelector("header")!
              .getBoundingClientRect();
            const h1 = el.querySelector("h1")!;
            const hs = getComputedStyle(h1);
            return {
              left: r.left,
              width: r.width,
              height: r.height,
              top: r.top,
              headerBottom: header.bottom,
              vw: document.documentElement.clientWidth,
              image: s.backgroundImage,
              h1Color: hs.color,
              h1Size: parseFloat(hs.fontSize),
              h1Height: h1.getBoundingClientRect().height,
              h1Text: h1.textContent!.trim(),
              h1Hyphens: hs.hyphens,
              h1Count: document.querySelectorAll("h1").length,
            };
          });
          expect(h.left).toBeLessThanOrEqual(0.5);
          expect(h.width).toBeGreaterThanOrEqual(h.vw - 1);
          expect(h.top).toBeGreaterThanOrEqual(h.headerBottom - 1);
          expect(h.image).toContain("linear-gradient");
          expect(h.image).toContain("135deg");
          expect(h.image).toContain("rgb(74, 52, 112)");
          expect(h.image).toContain("rgb(107, 76, 154)");
          expect(h.image).toContain("rgb(138, 104, 184)");
          expect(h.h1Color).toBe("rgb(255, 255, 255)");
          if (width >= 800) expect(h.h1Size).toBe(38);
          else
            expect(h.h1Size).toBeCloseTo(
              Math.min(25.6, Math.max(18, h.vw * 0.056)),
              0,
            );
          // One line: smaller type instead of splitting the word.
          expect(h.h1Height).toBeLessThan(h.h1Size * 1.3);
          expect(h.h1Text).toBe(H1[path][lang]);
          expect(h.h1Hyphens).toBe("manual");
          expect(h.h1Count).toBe(1);
          if (width === 360) {
            expect(h.height).toBeGreaterThanOrEqual(140);
            expect(h.height).toBeLessThanOrEqual(170);
          }
        }
      });

      test("white text keeps 4.5:1 on the gradient where it sits", async ({
        page,
      }) => {
        for (const width of [360, 1280]) {
          await open(page, path, lang, width);
          const worst = await hero(page).evaluate((el) => {
            const stops = [
              [0, [74, 52, 112]],
              [0.55, [107, 76, 154]],
              [1, [138, 104, 184]],
            ] as const;
            const hr = el.getBoundingClientRect();
            const a = (135 * Math.PI) / 180;
            const L =
              Math.abs(hr.width * Math.sin(a)) +
              Math.abs(hr.height * Math.cos(a));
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
              for (const x of [r.left, r.right])
                for (const y of [r.top, r.bottom])
                  min = Math.min(min, 1.05 / (lum(colorAt(x, y)) + 0.05));
            }
            return min;
          });
          expect(worst).toBeGreaterThanOrEqual(4.5);
        }
      });

      test("medallion sits top right, 64/96 px, white 4 px border, cream, alt empty", async ({
        page,
      }) => {
        for (const width of [360, 1280]) {
          await open(page, path, lang, width);
          const m = await page.locator(".legal-medallion").evaluate((el) => {
            const s = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            const h = el.closest(".legal-hero")!.getBoundingClientRect();
            const img = el.querySelector("img");
            return {
              w: r.width,
              h: r.height,
              radius: s.borderTopLeftRadius,
              border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`,
              bg: s.backgroundColor,
              alt: img?.getAttribute("alt"),
              imgOk: !!img && img.complete && img.naturalWidth > 0,
              inRight: r.left > h.left + h.width / 2,
              inTop: r.top >= h.top && r.top < h.top + h.height / 2,
              inside: r.right <= h.right && r.bottom <= h.bottom + 0.5,
            };
          });
          const size = width >= 800 ? 96 : 64;
          expect(m.w).toBe(size);
          expect(m.h).toBe(size);
          expect(m.radius === "50%" || parseFloat(m.radius) >= size / 2).toBe(
            true,
          );
          expect(m.border).toBe("4px solid rgb(255, 255, 255)");
          const [r, g, b] = m.bg.match(/\d+/g)!.map(Number);
          expect(r).toBeGreaterThanOrEqual(240);
          expect(g).toBeGreaterThanOrEqual(230);
          expect(r - b).toBeGreaterThanOrEqual(10);
          expect(m.alt).toBe("");
          expect(m.imgOk).toBe(true);
          expect(m.inRight && m.inTop && m.inside).toBe(true);
        }
      });

      test("the stand chip is shown once, in the hero", async ({ page }) => {
        await open(page, path, lang);
        const chip = hero(page).locator(".legal-stand");
        await expect(page.locator(".legal-stand")).toHaveCount(1);
        await expect(chip).toBeVisible();
        await expect(chip).toHaveText(STAND[lang]);
        const fg = await chip.evaluate((el) => getComputedStyle(el).color);
        expect(fg).toBe("rgb(255, 255, 255)");
        const body = (await page.locator("body").innerText()).split(
          "03.12.2026",
        );
        expect(body.length - 1).toBe(1);
      });

      test("cards overlap the hero by 24 px and are 12 px apart", async ({
        page,
      }) => {
        for (const width of [360, 1280]) {
          await open(page, path, lang, width);
          const g = await page.evaluate(() => {
            const h = document
              .querySelector(".legal-hero")!
              .getBoundingClientRect();
            const cs = [
              ...document.querySelectorAll(
                ".legal-glance, details.legal-section",
              ),
            ].map((c) => c.getBoundingClientRect());
            return { heroBottom: h.bottom, cs };
          });
          expect(g.heroBottom - g.cs[0].top).toBeCloseTo(24, 0);
          const gaps = g.cs.slice(1).map((c, i) => c.top - g.cs[i].bottom);
          if (width >= 800)
            for (const gap of gaps) expect(gap).toBeCloseTo(12, 0);
          else expect(gaps[0]).toBeCloseTo(12, 0);
        }
      });

      test("each section is its own card with tile left of the h2", async ({
        page,
      }) => {
        await open(page, path, lang, 1280);
        const { headings } = legalParts(legalMarkdown(kind, lang));
        expect(await sections(page).count()).toBe(headings.length);
        const rows = await sections(page).evaluateAll((els) =>
          els.map((el) => {
            const tile = el.querySelector("summary .legal-icon")!;
            const h2 = el.querySelector("summary h2")!;
            const tr = tile.getBoundingClientRect();
            const hr = h2.getBoundingClientRect();
            const hs = getComputedStyle(h2);
            const ts = getComputedStyle(tile);
            const p = el.querySelector(".legal-body p, .legal-body li");
            const ps = p ? getComputedStyle(p) : null;
            return {
              h2: h2.textContent!.trim(),
              tw: tr.width,
              th: tr.height,
              tradius: ts.borderTopLeftRadius,
              tbg: ts.backgroundColor,
              aria: tile.getAttribute("aria-hidden"),
              svg: tile.querySelector("svg")?.getBoundingClientRect().width,
              stroke: tile.querySelector("svg")
                ? getComputedStyle(tile.querySelector("svg")!).stroke
                : "",
              left: tr.right <= hr.left + 0.5,
              mid:
                Math.abs(tr.top + tr.height / 2 - (hr.top + hr.height / 2)) <=
                12,
              size: parseFloat(hs.fontSize),
              color: hs.color,
              weight: hs.fontWeight,
              hyph: hs.hyphens,
              pSize: ps ? parseFloat(ps.fontSize) : 0,
              pLine: ps
                ? parseFloat(ps.lineHeight) / parseFloat(ps.fontSize)
                : 0,
            };
          }),
        );
        expect(rows.map((r) => r.h2)).toEqual(headings);
        for (const r of rows) {
          expect([r.tw, r.th]).toEqual([40, 40]);
          expect(r.tradius).toBe("12px");
          expect(r.tbg).not.toBe("rgba(0, 0, 0, 0)");
          expect(r.aria).toBe("true");
          expect(r.svg).toBe(22);
          expect(r.stroke).toBe("rgb(255, 255, 255)");
          expect(r.left && r.mid).toBe(true);
          expect(r.size).toBe(18);
          expect(r.color).toBe("rgb(74, 52, 112)");
          expect(Number(r.weight)).toBeGreaterThanOrEqual(800);
          expect(r.hyph).toBe("manual");
          expect(r.pSize).toBe(16);
          expect(r.pLine).toBeCloseTo(1.6, 1);
        }
      });

      test("all earlier headings and paragraphs are still in the DOM", async ({
        page,
      }) => {
        await open(page, path, lang);
        const { headings, texts } = legalParts(legalMarkdown(kind, lang));
        const dom = (await page.evaluate(() => document.body.textContent ?? ""))
          .replace(/\s+/g, " ")
          .trim();
        for (const h of headings) expect(dom, h).toContain(h);
        for (const t of texts) {
          // The privacy "Stand" line became the hero chip.
          if (path === "/privacy" && /^(Stand|As of):/.test(t)) continue;
          expect(dom, t.slice(0, 60)).toContain(t);
        }
      });
    });
  }
}

for (const lang of ["de", "en"] as const) {
  test(`/privacy ${lang}: glance card with three rows and coloured tiles`, async ({
    page,
  }) => {
    await open(page, "/privacy", lang);
    const glance = page.locator(".legal-glance");
    await expect(glance).toHaveCount(1);
    await expect(glance.getByRole("heading", { level: 2 })).toHaveText(
      GLANCE_TITLE[lang],
    );
    // First card after the hero.
    const first = await cards(page)
      .first()
      .evaluate((el) => el.classList.contains("legal-glance"));
    expect(first).toBe(true);
    const rows = glance.locator(".legal-glance-row");
    await expect(rows).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const row = rows.nth(i);
      await expect(row).toContainText(GLANCE[lang][i]);
      const tile = row.locator(".legal-icon");
      const t = await tile.evaluate((el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const svg = el.querySelector("svg");
        return {
          w: r.width,
          h: r.height,
          radius: s.borderTopLeftRadius,
          bg: s.backgroundColor,
          aria: el.getAttribute("aria-hidden"),
          svgW: svg?.getBoundingClientRect().width,
          stroke: svg ? getComputedStyle(svg).stroke : "",
        };
      });
      expect([t.w, t.h]).toEqual([40, 40]);
      expect(t.radius).toBe("12px");
      expect(t.bg).toBe(TILE_COLORS[i]);
      expect(t.aria).toBe("true");
      expect(t.svgW).toBe(22);
      expect(t.stroke).toBe("rgb(255, 255, 255)");
    }
  });
}

test("/imprint has no glance card", async ({ page }) => {
  await open(page, "/imprint", "de");
  await expect(page.locator(".legal-glance")).toHaveCount(0);
});

for (const { path } of PAGES) {
  test.describe(`${path} accordion`, () => {
    test("below 800 px the first section is open, the others closed", async ({
      page,
    }) => {
      for (const width of [320, 360, 799]) {
        await open(page, path, "de", width);
        const open_ = await sections(page).evaluateAll((els) =>
          els.map((e) => (e as HTMLDetailsElement).open),
        );
        expect(open_[0]).toBe(true);
        expect(open_.slice(1).every((o) => !o)).toBe(true);
        expect(open_.length).toBeGreaterThan(1);
      }
    });

    test("summary is at least 44 px with a 44 px plus/minus area", async ({
      page,
    }) => {
      await open(page, path, "de");
      const n = await sections(page).count();
      for (let i = 0; i < n; i++) {
        const sec = sections(page).nth(i);
        const closed = await sec.evaluate(
          (e) => !(e as HTMLDetailsElement).open,
        );
        const info = await sec.locator("summary").evaluate((s) => {
          const a = getComputedStyle(s, "::after");
          return {
            h: s.getBoundingClientRect().height,
            w: s.getBoundingClientRect().width,
            aw: parseFloat(a.width),
            ah: parseFloat(a.height),
            content: a.content,
            cursor: getComputedStyle(s).cursor,
          };
        });
        expect(info.h).toBeGreaterThanOrEqual(44);
        expect(info.aw).toBeGreaterThanOrEqual(44);
        expect(info.ah).toBeGreaterThanOrEqual(44);
        expect(info.content).toBe(closed ? '"+"' : '"−"');
        expect(info.cursor).toBe("pointer");
      }
    });

    test("click toggles a section", async ({ page }) => {
      await open(page, path, "de");
      const sec = sections(page).nth(1);
      await expect(sec).not.toHaveAttribute("open", "");
      await sec.locator("summary").click();
      await expect(sec).toHaveAttribute("open", "");
      await expect(sec.locator(".legal-body")).toBeVisible();
      await sec.locator("summary").click();
      await expect(sec).not.toHaveAttribute("open", "");
      await sections(page).first().locator("summary").click();
      await expect(sections(page).first()).not.toHaveAttribute("open", "");
    });

    test("Enter and Space toggle, focus ring is visible", async ({ page }) => {
      await open(page, path, "de");
      const sec = sections(page).nth(1);
      const summary = sec.locator("summary");
      await summary.focus();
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
      await page.keyboard.press("Enter");
      await expect(sec).toHaveAttribute("open", "");
      await page.keyboard.press("Enter");
      await expect(sec).not.toHaveAttribute("open", "");
      await page.keyboard.press("Space");
      await expect(sec).toHaveAttribute("open", "");
      await page.keyboard.press("Space");
      await expect(sec).not.toHaveAttribute("open", "");
    });

    test("from 800 px all sections are open and cannot be closed", async ({
      page,
    }) => {
      for (const width of [800, 1280]) {
        await open(page, path, "de", width);
        const n = await sections(page).count();
        for (let i = 0; i < n; i++) {
          const sec = sections(page).nth(i);
          await expect(sec).toHaveAttribute("open", "");
          const info = await sec.locator("summary").evaluate((s) => {
            const a = getComputedStyle(s, "::after");
            return {
              cursor: getComputedStyle(s).cursor,
              marker: a.display === "none" || a.content === "none",
            };
          });
          expect(info.cursor).not.toBe("pointer");
          expect(info.marker).toBe(true);
          await sec
            .locator("summary")
            .evaluate((s) => (s as HTMLElement).click());
          await expect(sec).toHaveAttribute("open", "");
          await sec.locator("summary").focus();
          await page.keyboard.press("Enter");
          await expect(sec).toHaveAttribute("open", "");
          await page.keyboard.press("Space");
          await expect(sec).toHaveAttribute("open", "");
          await expect(sec.locator(".legal-body")).toBeVisible();
        }
      }
    });

    test("widening the window from phone to desktop opens all sections", async ({
      page,
    }) => {
      await open(page, path, "de", 360);
      await page.setViewportSize({ width: 1280, height: 800 });
      const n = await sections(page).count();
      for (let i = 0; i < n; i++)
        await expect(sections(page).nth(i)).toHaveAttribute("open", "");
    });
  });
}

test("signed out: footer with both links is there", async ({ page }) => {
  await page.goto("/privacy");
  await expect(hero(page)).toHaveCount(1);
  const footer = page.getByRole("contentinfo");
  await expect(footer).toBeVisible();
  await expect(footer.getByRole("link", { name: "Impressum" })).toBeVisible();
});

test("signed in: back link ‹ Konto in the header", async ({ page }) => {
  await register(page, uniqueEmail());
  await page.goto("/privacy");
  await expect(hero(page)).toHaveCount(1);
  await expect(headerBack(page, "Konto")).toBeVisible();
  await expect(headerBack(page, "Konto")).toHaveText("‹ Konto");
  await page.goto("/imprint");
  await expect(headerBack(page, "Konto")).toBeVisible();
});
