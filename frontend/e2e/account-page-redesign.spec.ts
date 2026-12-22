import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { chooseLanguage, register, uniqueEmail } from "./helpers";

// Account page redesign with icon concept (13.12.2026), spec konto-seite-icons.md, mockup 175-konto.
// Contract for the implementation (no class names needed, rows are found by role and text):
// - Head card: gradient background, avatar 104 px, yellow pencil badge 36 px (#ffd95a) as link to
//   the avatar page with aria-hidden and tabindex=-1 (visual second target), address 17 px/700 white,
//   chip "Angemeldet"/"Signed in".
// - Groups with h2: Settings (change avatar, sign out), Legal (privacy, imprint) as white cards.
// - Row: link or button, name = title, description = subtitle, min 64 px, tile 40x40 radius 12 with svg[aria-hidden=true] as first child,
//   title 16 px/700, subtitle 14 px, chevron svg at the right.
// - Danger zone: dashed border, 22 px below the legal card, trash tile, dialog as before.
// - Bottom navigation and account menu show icons before the text.

type Lang = "de" | "en";

const T = {
  de: {
    settings: "Einstellungen",
    legal: "Rechtliches",
    avatar: ["Avatar ändern", "Such dir ein Maskottchen aus"],
    logout: ["Abmelden", "Auf diesem Gerät"],
    privacy: ["Datenschutz", "Was wir speichern und warum"],
    imprint: ["Impressum", "Wer hinter Jausi steckt"],
    del: ["Konto löschen …", "Entfernt dein Konto und alle Daten"],
    chip: "Angemeldet",
    menu: "Konto-Menü",
    delFinal: "Konto endgültig löschen",
    pantry: "Vorrat",
    recipes: "Rezepte",
  },
  en: {
    settings: "Settings",
    legal: "Legal",
    avatar: ["Change avatar", "Pick a mascot"],
    logout: ["Sign out", "On this device"],
    privacy: ["Privacy", "What we store and why"],
    imprint: ["Legal notice", "Who is behind Jausi"],
    del: ["Delete account …", "Removes your account and all data"],
    chip: "Signed in",
    menu: "Account menu",
    delFinal: "Delete account permanently",
    pantry: "Pantry",
    recipes: "Recipes",
  },
} as const;

type RowKey = "avatar" | "logout" | "privacy" | "imprint" | "del";
const ROWS: RowKey[] = ["avatar", "logout", "privacy", "imprint", "del"];

function main(page: Page): Locator {
  return page.getByRole("main");
}
/** The whole row: a link or a button holding the title text. */
function row(page: Page, lang: Lang, key: RowKey): Locator {
  const [title] = T[lang][key];
  // The pencil badge has no text, so the row is the last link or button that starts with the title.
  return main(page)
    .locator("a, button")
    .filter({ hasText: new RegExp(`^\\s*${title}`) })
    .last();
}
function badge(page: Page): Locator {
  // Visual second target only: hidden from the accessibility tree, not in the tab order.
  return main(page).locator('a[href$="/account/avatar"][aria-hidden="true"]');
}
function email(page: Page, addr: string): Locator {
  return main(page).getByText(addr, { exact: true });
}
async function signedIn(page: Page, lang: Lang, addr = uniqueEmail()) {
  await register(page, addr);
  if (lang === "en") await chooseLanguage(page, "English");
  await page.goto("/account");
  await expect(email(page, addr)).toBeVisible();
  return addr;
}
async function css(l: Locator, props: string[]): Promise<string[]> {
  return l.evaluate(
    (el, p) => p.map((k) => getComputedStyle(el).getPropertyValue(k)),
    props,
  );
}
async function size(l: Locator) {
  const b = (await l.boundingBox())!;
  return {
    w: Math.round(b.width * 10) / 10,
    h: Math.round(b.height * 10) / 10,
  };
}
/** Marks the first ancestor (or the element itself) matching the predicate source and returns it. */
let probeCount = 0;
async function ancestor(l: Locator, predicate: string): Promise<Locator> {
  // One marker value per call, so earlier results stay addressable and do not collide.
  const id = String(++probeCount);
  const found = await l.evaluate(
    (el, [src, mark]) => {
      const fn = new Function("el", "cs", `return (${src})(el, cs)`);
      for (let n: Element | null = el; n; n = n.parentElement) {
        if (fn(n, getComputedStyle(n))) {
          n.setAttribute("data-probe", mark!);
          return true;
        }
      }
      return false;
    },
    [predicate, id] as const,
  );
  expect(found, `ancestor matching ${predicate}`).toBe(true);
  return l.page().locator(`[data-probe="${id}"]`);
}
async function noHScroll(page: Page, what: string) {
  const s = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  expect(s.sw, `${what}: scrollWidth <= innerWidth`).toBeLessThanOrEqual(s.iw);
}

const GRADIENT = `(el, cs) => cs.backgroundImage.includes("gradient")`;
const WHITE_CARD = `(el, cs) => cs.backgroundColor === "rgb(255, 255, 255)" && cs.borderTopWidth === "1px" && cs.borderTopStyle === "solid"`;
const DASHED = `(el, cs) => cs.borderTopStyle === "dashed"`;

for (const lang of ["de", "en"] as const) {
  const t = T[lang];
  test.describe(`account page redesign (${lang})`, () => {
    test(`head card: gradient, avatar 104, pencil badge 36, address, chip`, async ({
      page,
    }) => {
      const addr = await signedIn(page, lang);
      for (const width of [360, 320, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/account");
        const head = await ancestor(email(page, addr), GRADIENT);
        const [img, bg] = await css(head, [
          "background-image",
          "background-color",
        ]);
        expect(img, `${width}: gradient`).toContain("gradient");
        expect(bg === "rgb(107, 76, 154)" && img === "none", "not flat").toBe(
          false,
        );
        const avatar = head.locator(".account-avatar").first();
        expect(await size(avatar), `${width}: avatar`).toEqual({
          w: 104,
          h: 104,
        });
        const b = badge(page);
        await expect(b).toBeVisible();
        expect(await size(b), `${width}: badge`).toEqual({ w: 36, h: 36 });
        expect((await css(b, ["background-color"]))[0]).toBe(
          "rgb(255, 217, 90)",
        );
        await expect(b).toHaveAttribute("href", /\/account\/avatar$/);
        await expect(b).toHaveAttribute("tabindex", "-1");
        await expect(b.locator("svg")).toHaveCount(1);
        const [fs, fw, color, wrap] = await css(email(page, addr), [
          "font-size",
          "font-weight",
          "color",
          "overflow-wrap",
        ]);
        expect([fs, fw, color, wrap], `${width}: address`).toEqual([
          "17px",
          "700",
          "rgb(255, 255, 255)",
          "anywhere",
        ]);
        await expect(head.getByText(t.chip, { exact: true })).toBeVisible();
        await noHScroll(page, `${width}`);
      }
    });

    test(`pencil badge: touch target at least 44 px, tap opens the avatar page`, async ({
      page,
    }) => {
      await signedIn(page, lang);
      await page.setViewportSize({ width: 360, height: 800 });
      const box = (await badge(page).boundingBox())!;
      expect(box.width, "visible size").toBe(36);
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      for (const [dx, dy] of [
        [21, 0],
        [-21, 0],
        [0, 21],
        [0, -21],
      ]) {
        const hit = await page.evaluate(
          ([x, y]) =>
            !!document
              .elementFromPoint(x, y)
              ?.closest('a[href$="/account/avatar"][aria-hidden="true"]'),
          [cx + dx, cy + dy],
        );
        expect(hit, `hit area at ${dx},${dy}`).toBe(true);
      }
      await page.mouse.click(cx + 21, cy + 21);
      await expect(page).toHaveURL(/\/account\/avatar$/);
    });

    test(`75-character address wraps without horizontal scroll`, async ({
      page,
    }) => {
      const id = randomUUID();
      const addr = `${"a".repeat(75 - "@example.org".length - id.length - 1)}-${id}@example.org`;
      expect(addr).toHaveLength(75);
      await signedIn(page, lang, addr);
      for (const width of [320, 360]) {
        await page.setViewportSize({ width, height: 800 });
        await noHScroll(page, `${width}`);
      }
    });

    test(`groups, cards and rows`, async ({ page }) => {
      await signedIn(page, lang);
      for (const width of [360, 320, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/account");
        for (const h of [t.settings, t.legal])
          await expect(
            main(page).getByRole("heading", { level: 2, name: h, exact: true }),
          ).toBeVisible();
        for (const key of ROWS) {
          const r = row(page, lang, key);
          const [title, sub] = t[key];
          await expect(r, `${width} ${key}`).toBeVisible();
          expect(["A", "BUTTON"]).toContain(await r.evaluate((e) => e.tagName));
          await expect(r).toHaveAccessibleName(title, { exact: true });
          await expect(r).toHaveAccessibleDescription(sub);
          expect(
            (await size(r)).h,
            `${key}: min height`,
          ).toBeGreaterThanOrEqual(64);
          const tile = r.locator("> :first-child");
          expect(await size(tile), `${key}: tile`).toEqual({ w: 40, h: 40 });
          expect((await css(tile, ["border-top-left-radius"]))[0]).toBe("12px");
          await expect(tile.locator("svg[aria-hidden='true']")).toHaveCount(1);
          const ttl = r.getByText(title, { exact: true });
          expect(
            await css(ttl, ["font-size", "font-weight"]),
            `${key}: title`,
          ).toEqual(["16px", "700"]);
          if (key === "del")
            expect((await css(ttl, ["color"]))[0]).toBe("rgb(180, 35, 24)");
          else expect((await css(ttl, ["color"]))[0]).toBe("rgb(74, 50, 112)");
          expect(
            (await css(r.getByText(sub, { exact: true }), ["font-size"]))[0],
          ).toBe("14px");
          // Chevron: last svg of the row, right of the text.
          const chev = r.locator("svg").last();
          const cb = (await chev.boundingBox())!;
          const sb = (await r.getByText(sub, { exact: true }).boundingBox())!;
          expect(cb.x, `${key}: chevron right of text`).toBeGreaterThan(
            sb.x + sb.width - 1,
          );
        }
        // Tile colours by meaning.
        const col = async (k: RowKey) =>
          (
            await css(row(page, lang, k).locator("> :first-child"), [
              "background-color",
            ])
          )[0];
        expect(await col("privacy"), "green").not.toBe(await col("imprint"));
        expect(await col("logout"), "orange").not.toBe(await col("avatar"));
        expect(await col("logout")).not.toBe(await col("privacy"));
        expect(await col("avatar")).toBe(await col("imprint"));
        // White cards.
        for (const key of ["avatar", "logout", "privacy", "imprint"] as const) {
          const card = await ancestor(row(page, lang, key), WHITE_CARD);
          expect(
            await css(card, [
              "border-top-color",
              "border-top-width",
              "border-top-left-radius",
            ]),
            `${key}: card`,
          ).toEqual(["rgb(227, 217, 238)", "1px", "16px"]);
        }
        await noHScroll(page, `${width}`);
      }
    });

    test(`danger zone: dashed, 22 px below Legal, same dialog`, async ({
      page,
    }) => {
      await signedIn(page, lang);
      const del = row(page, lang, "del");
      const zone = await ancestor(del, DASHED);
      const [style, width] = await css(zone, [
        "border-top-style",
        "border-top-width",
      ]);
      // 1.5 px is the design value; at device pixel ratio 1 Chrome computes it as 1px.
      expect(style).toBe("dashed");
      expect(width).toMatch(/^1(\.5)?px$/);
      const legal = await ancestor(row(page, lang, "imprint"), WHITE_CARD);
      const lb = (await legal.boundingBox())!;
      const zb = (await zone.boundingBox())!;
      expect(Math.round(zb.y - (lb.y + lb.height))).toBe(22);
      await expect(
        del.locator("svg[aria-hidden='true']").first(),
      ).toBeVisible();
      await expect(del).toHaveAttribute("aria-expanded", "false");
      await del.click();
      await expect(del).toHaveAttribute("aria-expanded", "true");
      await page.getByRole("button", { name: t.delFinal, exact: true }).click();
      await expect(page.locator("input[type=password]")).toBeVisible();
    });

    test(`tab order and axe`, async ({ page }) => {
      await signedIn(page, lang);
      await page.setViewportSize({ width: 360, height: 800 });
      await row(page, lang, "avatar").focus();
      const seen: string[] = [];
      for (let i = 0; i < 5; i++) {
        seen.push(
          await page.evaluate(
            () => document.activeElement?.textContent?.trim() ?? "",
          ),
        );
        await page.keyboard.press("Tab");
      }
      const order = [
        t.avatar[0],
        t.logout[0],
        t.privacy[0],
        t.imprint[0],
        t.del[0],
      ];
      order.forEach((start, i) =>
        expect(seen[i], `tab stop ${i}`).toMatch(new RegExp(`^${start}`)),
      );
      await expect(badge(page)).toHaveAttribute("tabindex", "-1");
      const result = await new AxeBuilder({ page }).analyze();
      expect(result.violations).toEqual([]);
    });

    test(`200 % text at 320 px: tile stays square, no horizontal scroll`, async ({
      page,
    }) => {
      await signedIn(page, lang);
      await page.setViewportSize({ width: 320, height: 800 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      for (const key of ROWS) {
        const r = row(page, lang, key);
        await expect(r).toBeVisible();
        expect(await size(r.locator("> :first-child")), key).toEqual({
          w: 40,
          h: 40,
        });
      }
      await noHScroll(page, "200%");
    });

    test(`bottom navigation shows 24 px icons before the text`, async ({
      page,
    }) => {
      await signedIn(page, lang);
      await page.setViewportSize({ width: 360, height: 800 });
      const nav = page.getByRole("navigation", {
        name: lang === "de" ? "Hauptnavigation" : "Main navigation",
      });
      for (const name of [t.pantry, t.recipes]) {
        const link = nav.getByRole("link", { name, exact: true });
        const icon = link.locator("svg[aria-hidden='true']");
        await expect(icon).toHaveCount(1);
        expect(await size(icon)).toEqual({ w: 24, h: 24 });
        const ib = (await icon.boundingBox())!;
        const tb = (await link.getByText(name, { exact: true }).boundingBox())!;
        expect(
          ib.y + ib.height / 2,
          `${name}: icon above or left of text`,
        ).toBeLessThanOrEqual(tb.y + tb.height);
        expect(ib.x <= tb.x || ib.y < tb.y, `${name}: icon before text`).toBe(
          true,
        );
      }
    });

    test(`account menu: 32 px tile with icon before each entry, divider stays`, async ({
      page,
    }) => {
      await signedIn(page, lang);
      for (const width of [360, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/recipes");
        await page
          .getByRole("banner")
          .getByRole("button", { name: t.menu, exact: true })
          .click();
        const menu = page.getByRole("region", { name: t.menu });
        await expect(menu).toBeVisible();
        const entries = menu.locator("a, button");
        await expect(entries).toHaveCount(5);
        for (const el of await entries.all()) {
          const tile = el.locator("> :first-child");
          expect(await size(tile), `${width}: tile`).toEqual({ w: 32, h: 32 });
          await expect(tile.locator("svg[aria-hidden='true']")).toHaveCount(1);
        }
        // Divider before sign out stays.
        await expect(menu.locator("hr")).toHaveCount(1);
        const names = await entries.evaluateAll((els) =>
          els.map((e) => (e.textContent ?? "").trim()),
        );
        expect(names[4]).toBe(t.logout[0]);
        await page.keyboard.press("Escape");
      }
    });
  });
}
