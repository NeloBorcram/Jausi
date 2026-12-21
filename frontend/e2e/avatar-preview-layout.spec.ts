import { expect, test, type Page } from "@playwright/test";
import {
  applyButton,
  AVATAR_CHOICES,
  AVATAR_UI,
  avatarGroup,
  avatarRadio,
  cancelButton,
  chooseLanguage,
  openAvatarPage,
  pickWithMouse,
  previewCircle,
  previewText,
  register,
  tileBox,
  uniqueEmail,
  type Box,
} from "./helpers";

// #174 (v3) layout: card, preview size, selection tiles, buttons, no overflow, nothing moves.
// UX spec: beratung/vorgaben-visuell/174-avatare.md section 4. Replaces avatar-layout.spec.ts.

type Lang = "de" | "en";
const WIDTHS = [320, 360, 390, 479, 480, 768, 1280];
const VIOLET = "rgb(107, 76, 154)";

const previewSize = (w: number) => (w < 360 ? 136 : w < 480 ? 150 : 180);
const tileSize = (w: number) => (w < 360 ? 52 : w < 480 ? 56 : 64);
const columns = (w: number) => (w < 480 ? 4 : 5);

async function open(page: Page, lang: Lang = "de") {
  await register(page, uniqueEmail());
  if (lang === "en") await chooseLanguage(page, "English");
  await openAvatarPage(page, lang);
}

async function allTiles(page: Page): Promise<Box[]> {
  const out: Box[] = [];
  for (const radio of await avatarGroup(page).getByRole("radio").all())
    out.push(await tileBox(radio));
  return out;
}

/** Number of tiles in the first row. */
function firstRow(tiles: Box[]): Box[] {
  return tiles.filter((t) => Math.abs(t.y - tiles[0].y) < 2);
}

function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = c
      .match(/\d+(\.\d+)?/g)!
      .slice(0, 3)
      .map(Number)
      .map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

async function noHorizontalScroll(page: Page, what: string) {
  const r = await page.evaluate(() => {
    const w = window.innerWidth;
    const over: string[] = [];
    for (const el of document.querySelectorAll("main *")) {
      const b = el.getBoundingClientRect();
      if (b.width > 0 && (b.right > w + 0.5 || b.left < -0.5))
        over.push(`${el.tagName}.${el.className}`);
    }
    return { scroll: document.documentElement.scrollWidth > w, over };
  });
  expect(r.scroll, `${what}: page scroll`).toBe(false);
  expect(r.over, `${what}: elements outside the viewport`).toEqual([]);
}

for (const width of WIDTHS) {
  test.describe(`avatar page at ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("card, order, preview, texts, tiles, buttons", async ({ page }) => {
      await open(page);
      await pickWithMouse(page, "Käsi");

      // Card: centred, at most 520 px wide; order h1, preview, name, saying, choice, buttons.
      const h1 = page.getByRole("heading", { level: 1 });
      const card = (await h1.evaluate((el) => {
        const r = el.parentElement!.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      })) as Box;
      expect(card.width, "card width").toBeLessThanOrEqual(520);
      expect(
        Math.abs(card.x - (width - (card.x + card.width))),
        "card centred",
      ).toBeLessThanOrEqual(2);
      const circle = (await previewCircle(page))!;
      const name = (await previewText(page, "Käsi"))!;
      const saying = (await previewText(page, "Verspielt und gemütlich."))!;
      const group = (await avatarGroup(page).boundingBox())!;
      const apply = (await applyButton(page).boundingBox())!;
      const h1Box = (await h1.boundingBox())!;
      const ys = [h1Box.y, circle.y, name.y, saying.y, group.y, apply.y];
      expect(ys, "order of the blocks").toEqual([...ys].sort((a, b) => a - b));

      // Preview circle: size by width, 4 px violet border, picture 80-85 %, width/height set.
      expect(circle.width, "preview size").toBeCloseTo(previewSize(width), 0);
      expect(circle.borderColor).toBe(VIOLET);
      expect(parseFloat(circle.radius)).toBeGreaterThanOrEqual(
        circle.width / 2 - 1,
      );
      const img = circle.img!;
      expect(img.alt).toBe("");
      expect(img.widthAttr).not.toBeNull();
      expect(img.heightAttr).not.toBeNull();
      expect(
        img.width / circle.width,
        "figure fills 80-85 %",
      ).toBeGreaterThanOrEqual(0.78);
      expect(
        img.width / circle.width,
        "figure fills 80-85 %",
      ).toBeLessThanOrEqual(0.87);
      expect(img.naturalWidth, "source large enough").toBeGreaterThanOrEqual(
        192,
      );
      expect(
        Math.abs(circle.x + circle.width / 2 - width / 2),
        "preview centred",
      ).toBeLessThanOrEqual(2);

      // Name 20 px bold, saying 16 px, centred, AA contrast.
      expect(name.fontSize).toBe(20);
      expect(name.fontWeight).toBeGreaterThanOrEqual(700);
      expect(saying.fontSize).toBe(16);
      expect(
        contrast(saying.color, saying.bg),
        "saying contrast",
      ).toBeGreaterThanOrEqual(4.5);
      for (const t of [name, saying])
        expect(
          Math.abs(t.x + t.width / 2 - width / 2),
          "centred text",
        ).toBeLessThanOrEqual(2);

      // Tiles: round, size and columns by width, gap 8-12 px, targets >= 44 px.
      const tiles = await allTiles(page);
      expect(tiles).toHaveLength(10);
      for (const t of tiles) {
        expect(t.width, "tile width").toBeCloseTo(tileSize(width), 0);
        expect(t.height, "tile height").toBeCloseTo(tileSize(width), 0);
        expect(t.width).toBeGreaterThanOrEqual(44);
      }
      const row = firstRow(tiles);
      expect(row.length, "columns").toBe(columns(width));
      const gap = row[1].x - (row[0].x + row[0].width);
      expect(gap, "gap").toBeGreaterThanOrEqual(8);
      expect(gap, "gap").toBeLessThanOrEqual(12);
      const rowGap = tiles[columns(width)].y - (tiles[0].y + tiles[0].height);
      expect(rowGap, "row gap").toBeGreaterThanOrEqual(8);
      expect(rowGap, "row gap").toBeLessThanOrEqual(12);
      if (width < 480) {
        // 4 + 4 + 2, the last two centred.
        const last = tiles.slice(8);
        const left = last[0].x - group.x;
        const right = group.x + group.width - (last[1].x + last[1].width);
        expect(Math.abs(left - right), "last row centred").toBeLessThanOrEqual(
          2,
        );
        expect(Math.abs(last[0].y - last[1].y)).toBeLessThan(2);
      } else expect(tiles[5].y, "5 + 5").toBeGreaterThan(tiles[4].y);
      const round = await avatarRadio(page, "Käsi").evaluate((el) => {
        const id = el.getAttribute("id");
        const t =
          (id ? document.querySelector(`label[for="${id}"]`) : null) ?? el;
        return parseFloat(getComputedStyle(t).borderTopLeftRadius);
      });
      expect(round, "round tile").toBeGreaterThanOrEqual(
        tileSize(width) / 2 - 1,
      );

      // Buttons: ghost "Abbrechen" >= 44 px, "Übernehmen" 48 px and twice as wide, one row.
      const cancel = (await cancelButton(page).boundingBox())!;
      expect(cancel.height).toBeGreaterThanOrEqual(44);
      expect(apply.height).toBeCloseTo(48, 0);
      expect(
        Math.abs(cancel.y + cancel.height / 2 - (apply.y + apply.height / 2)),
      ).toBeLessThan(4);
      expect(cancel.x + cancel.width).toBeLessThanOrEqual(apply.x);
      expect(
        apply.width / cancel.width,
        "apply twice as wide",
      ).toBeGreaterThanOrEqual(1.8);
      expect(
        apply.width / cancel.width,
        "apply twice as wide",
      ).toBeLessThanOrEqual(2.2);

      await noHorizontalScroll(page, `${width}`);
    });

    test("chosen ring: 3 px violet frame plus a tick, inside the tile and the card", async ({
      page,
    }) => {
      await open(page);
      await pickWithMouse(page, "Käsi");
      const r = await avatarRadio(page, "Käsi").evaluate((el, VIOLETRGB) => {
        const id = el.getAttribute("id");
        const tile = ((id
          ? document.querySelector(`label[for="${id}"]`)
          : null) ?? el) as HTMLElement;
        const s = getComputedStyle(tile);
        const b = tile.getBoundingClientRect();
        const tick = getComputedStyle(tile, "::after").content;
        const card = document
          .querySelector("main h1")!
          .parentElement!.getBoundingClientRect();
        const outline =
          s.outlineStyle !== "none"
            ? parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset)
            : 0;
        const shadowOut =
          /^(?!.*inset)/.test(s.boxShadow) && s.boxShadow !== "none";
        return {
          border: s.borderTopWidth,
          color: s.borderTopColor,
          inset: s.boxShadow.includes("inset"),
          shadowColor: s.boxShadow.includes(VIOLETRGB),
          shadowOut,
          outline,
          tick:
            (tick !== "none" && tick !== "normal") ||
            tile.querySelector("svg, .tick, .check") !== null,
          left: b.left - outline,
          right: b.right + outline,
          cardLeft: card.left,
          cardRight: card.right,
        };
      }, VIOLET);
      const frame =
        (r.border === "3px" && r.color === VIOLET) ||
        (r.inset && r.shadowColor);
      expect(frame, JSON.stringify(r)).toBe(true);
      expect(r.tick, "tick, not only colour").toBe(true);
      expect(r.shadowOut && !r.inset, "no outer shadow ring").toBe(false);
      expect(r.left, "inside the card").toBeGreaterThanOrEqual(r.cardLeft);
      expect(r.right, "inside the card").toBeLessThanOrEqual(r.cardRight);
      expect(r.outline, "ring does not stick out").toBeLessThanOrEqual(0);
      // An unchosen tile has no tick.
      const other = await avatarRadio(page, "Apfi").evaluate((el) => {
        const id = el.getAttribute("id");
        const tile = ((id
          ? document.querySelector(`label[for="${id}"]`)
          : null) ?? el) as HTMLElement;
        const c = getComputedStyle(tile, "::after").content;
        return (c !== "none" && c !== "normal") ||
          tile.querySelector("svg, .tick, .check") !== null
          ? getComputedStyle(
              tile.querySelector("svg, .tick, .check") ?? tile,
              "::after",
            ).display
          : "none-found";
      });
      expect(other).toBe("none-found");
    });

    for (const lang of ["de", "en"] as const) {
      test(`nothing moves: choosing, offline, error (${lang})`, async ({
        page,
        context,
      }) => {
        await open(page, lang);
        const measure = async () => {
          const name = AVATAR_CHOICES[0][lang][0];
          void name;
          const circle = (await previewCircle(page))!;
          const group = (await avatarGroup(page).boundingBox())!;
          const apply = (await applyButton(page, lang).boundingBox())!;
          const cancel = (await cancelButton(page, lang).boundingBox())!;
          const first = await tileBox(
            avatarGroup(page).getByRole("radio").first(),
          );
          return {
            circleY: Math.round(circle.y),
            circleH: Math.round(circle.height),
            groupY: Math.round(group.y),
            groupH: Math.round(group.height),
            first,
            applyY: Math.round(apply.y),
            cancelY: Math.round(cancel.y),
            applyW: Math.round(apply.width),
          };
        };
        const reference = await measure();

        // Every choice, with one or two lines of saying: same places.
        for (const choice of AVATAR_CHOICES) {
          await pickWithMouse(page, choice[lang][0]);
          expect(await measure(), choice[lang][0]).toEqual(reference);
        }

        // Online <-> offline.
        await pickWithMouse(page, AVATAR_CHOICES[6][lang][0]);
        await context.setOffline(true);
        await expect(
          page.getByRole("status").filter({ hasText: AVATAR_UI[lang].offline }),
        ).toBeVisible();
        expect(await measure(), "offline").toEqual(reference);
        await context.setOffline(false);
        await expect(
          page.getByRole("status").filter({ hasText: AVATAR_UI[lang].offline }),
        ).toHaveCount(0);
        expect(await measure(), "online again").toEqual(reference);

        // Error: the buttons stay where they are.
        await page.route("**/api/account/avatar", (route) =>
          route.fulfill({
            status: 500,
            contentType: "application/json",
            body: "{}",
          }),
        );
        await applyButton(page, lang).click();
        await expect(page.getByRole("alert")).toHaveText(
          AVATAR_UI[lang].failed,
        );
        expect(await measure(), "error").toEqual(reference);
      });
    }

    test("longest saying stays inside, at most two lines, no ellipsis; no horizontal scroll (EN and DE)", async ({
      page,
    }) => {
      await open(page, "en");
      for (const lang of ["en", "de"] as const) {
        if (lang === "de") await chooseLanguage(page, "Deutsch");
        for (const choice of AVATAR_CHOICES) {
          const [name, saying] = choice[lang];
          await pickWithMouse(page, name);
          const t = (await previewText(page, saying))!;
          expect(t, saying).not.toBeNull();
          expect(t.height, `${saying}: at most two lines`).toBeLessThanOrEqual(
            t.lineHeight * 2 + 1,
          );
          expect(t.ellipsis, `${saying}: no ellipsis`).toBe(false);
          expect(t.cut, `${saying}: not cut`).toBe(false);
          await noHorizontalScroll(page, saying);
        }
      }
    });
  });
}

test.describe("200 % text", () => {
  for (const lang of ["de", "en"] as const) {
    test(`320 px with doubled font size (640x360 zoom equivalent): no scroll, wraps, 3 columns, buttons stacked (${lang})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await open(page, lang);
      await page.evaluate(() =>
        document.documentElement.style.setProperty(
          "font-size",
          "200%",
          "important",
        ),
      );
      await pickWithMouse(page, AVATAR_CHOICES[6][lang][0]); // longest saying
      await noHorizontalScroll(page, "200 %");

      for (const text of [
        AVATAR_CHOICES[6][lang][0],
        AVATAR_CHOICES[6][lang][1],
      ]) {
        const t = (await previewText(page, text))!;
        expect(t, text).not.toBeNull();
        expect(t.cut, `${text} not cut`).toBe(false);
        expect(t.x, text).toBeGreaterThanOrEqual(0);
        expect(t.x + t.width, text).toBeLessThanOrEqual(320);
      }
      const tiles = await allTiles(page);
      expect(firstRow(tiles).length, "columns at 200 %").toBe(3);
      for (const t of tiles) expect(t.width).toBeGreaterThanOrEqual(44);

      const apply = (await applyButton(page, lang).boundingBox())!;
      const cancel = (await cancelButton(page, lang).boundingBox())!;
      expect(apply.y, "apply on top").toBeLessThan(cancel.y);
      const group = (await avatarGroup(page).boundingBox())!;
      expect(apply.width, "full width").toBeGreaterThanOrEqual(group.width - 4);
      expect(cancel.width, "full width").toBeGreaterThanOrEqual(
        group.width - 4,
      );
      expect(apply.x + apply.width).toBeLessThanOrEqual(320);
    });
  }
});

test.describe("avatar sizes elsewhere", () => {
  for (const width of [320, 1280]) {
    test(`account head 104 px, menu head 40 px, header circle 44 px at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      await pickWithMouse(page, "Käsi");
      await applyButton(page).click();
      await expect(page).toHaveURL(/\/account$/);

      const head = page.locator(".account-head .account-avatar");
      const headImg = head.locator("img");
      await expect(headImg).toBeVisible();
      for (const el of [head, headImg]) {
        const b = (await el.boundingBox())!;
        expect.soft(b.width, "account head width").toBeGreaterThanOrEqual(100);
        expect.soft(b.width, "account head width").toBeLessThanOrEqual(108);
        expect
          .soft(b.height, "account head height")
          .toBeGreaterThanOrEqual(100);
        expect.soft(b.height, "account head height").toBeLessThanOrEqual(108);
      }
      const button = page
        .getByRole("banner")
        .getByRole("button", { name: "Konto-Menü", exact: true });
      expect((await button.boundingBox())!.width).toBe(44);
      const circle = (await button.locator(".account-avatar").boundingBox())!;
      expect.soft(circle.width, "header circle").toBeCloseTo(44, 0);
      expect.soft(circle.height, "header circle").toBeCloseTo(44, 0);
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
