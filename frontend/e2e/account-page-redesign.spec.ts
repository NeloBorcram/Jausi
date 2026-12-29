import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { chooseLanguage, register, uniqueEmail } from "./helpers";

// Account page (#173, redesign of 13.12.2026): rows for settings and legal pages, the danger
// zone, offline hints, keyboard, layout and axe. A failed deletion: account-delete-keyboard.spec.ts.

type Lang = "de" | "en";

/** Title (accessible name) and subtitle (description) of the rows, in their order. */
const ROWS = {
  de: [
    ["Avatar ändern", "Such dir ein Maskottchen aus"],
    ["Abmelden", "Auf diesem Gerät"],
    ["Datenschutz", "Was wir speichern und warum"],
    ["Impressum", "Wer hinter Jausi steckt"],
    ["Konto löschen …", "Entfernt dein Konto und alle Daten"],
  ],
  en: [
    ["Change avatar", "Pick a mascot"],
    ["Sign out", "On this device"],
    ["Privacy", "What we store and why"],
    ["Legal notice", "Who is behind Jausi"],
    ["Delete account …", "Removes your account and all data"],
  ],
} as const;
const HEADINGS = {
  de: ["Einstellungen", "Rechtliches"],
  en: ["Settings", "Legal"],
} as const;

function main(page: Page): Locator {
  return page.getByRole("main");
}
/** A row of the page: a link or a button with exactly this name. */
function row(page: Page, name: string): Locator {
  return main(page)
    .getByRole("button", { name, exact: true })
    .or(main(page).getByRole("link", { name, exact: true }));
}
const dangerTrigger = (page: Page) => row(page, "Konto löschen …");
const deleteFinal = (page: Page) =>
  page.getByRole("button", { name: "Konto endgültig löschen", exact: true });

async function open(page: Page, email = uniqueEmail()): Promise<void> {
  await register(page, email);
  await page.goto("/account");
  await expect(main(page).getByText(email, { exact: true })).toBeVisible();
}

/** 75 characters, unique. */
function longEmail(): string {
  const id = randomUUID();
  const email = `${"a".repeat(75 - "@example.org".length - id.length - 1)}-${id}@example.org`;
  expect(email).toHaveLength(75);
  return email;
}

/** No sideways scroll; rows are big enough to tap, inside the page, not cut off, not overlapping. */
async function expectLayout(page: Page, lang: Lang, what: string) {
  const s = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  expect(s.sw, `${what}: scrollWidth <= innerWidth`).toBeLessThanOrEqual(s.iw);
  let bottom = 0;
  for (const [name] of ROWS[lang]) {
    const r = row(page, name);
    await expect(r, `${what}: ${name}`).toBeVisible();
    const b = (await r.boundingBox())!;
    expect(b.height, `${what}: ${name} height`).toBeGreaterThanOrEqual(44);
    expect(b.y, `${what}: ${name} overlaps`).toBeGreaterThanOrEqual(
      bottom - 0.5,
    );
    expect(b.x, `${what}: ${name} left`).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, `${what}: ${name} right`).toBeLessThanOrEqual(s.iw);
    expect(
      await r.evaluate((el) => el.scrollWidth > el.clientWidth),
      `${what}: ${name} cut off`,
    ).toBe(false);
    bottom = b.y + b.height;
  }
}

test("rows: exact names and descriptions, headings (German and English)", async ({
  page,
}) => {
  await open(page);
  for (const lang of ["de", "en"] as const) {
    if (lang === "en") await chooseLanguage(page, "English");
    for (const name of HEADINGS[lang])
      await expect(
        main(page).getByRole("heading", { level: 2, name, exact: true }),
      ).toBeVisible();
    for (const [title, sub] of ROWS[lang]) {
      const r = row(page, title);
      await expect(r, title).toHaveCount(1);
      await expect(r).toHaveAccessibleName(title);
      await expect(r).toHaveAccessibleDescription(sub);
    }
  }
});

test("layout at 320, 360 and 1280 px and with 200 % text, with a 75-character address", async ({
  page,
}) => {
  const email = longEmail();
  await open(page, email);
  for (const width of [360, 1280, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expectLayout(page, "de", `${width}`);
  }
  // At 320 px the address breaks after "@" or before dots, never inside the domain ending.
  const characters = await main(page)
    .getByText(email, { exact: true })
    .evaluate((el) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const out: { ch: string; y: number }[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n as Text;
        for (let i = 0; i < t.length; i++) {
          const r = document.createRange();
          r.setStart(t, i);
          r.setEnd(t, i + 1);
          const b = r.getClientRects()[0];
          if (b) out.push({ ch: t.data[i]!, y: Math.round(b.top) });
        }
      }
      return out;
    });
  expect(characters.map((c) => c.ch).join("")).toBe(email);
  expect(
    new Set(characters.slice(-"example.org".length).map((c) => c.y)).size,
    "example.org stays on one line",
  ).toBe(1);
  // White on a gradient: axe cannot measure this contrast, so the lightest colour counts.
  const worst = await main(page)
    .getByText(email, { exact: true })
    .evaluate((el) => {
      const lum = (rgb: string) => {
        const [r, g, b] = rgb
          .match(/\d+(\.\d+)?/g)!
          .slice(0, 3)
          .map((v) => {
            const c = Number(v) / 255;
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const head = getComputedStyle(el.closest(".account-head")!);
      const stops = head.backgroundImage.match(/rgba?\([^)]*\)/g) ?? [
        head.backgroundColor,
      ];
      const text = lum(getComputedStyle(el).color);
      return Math.min(
        ...stops
          .map(lum)
          .map(
            (bg) => (Math.max(text, bg) + 0.05) / (Math.min(text, bg) + 0.05),
          ),
      );
    });
  expect(worst, "contrast of the address").toBeGreaterThanOrEqual(4.5);

  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await expectLayout(page, "de", "320, 200 % text");
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
  await chooseLanguage(page, "English");
  await expectLayout(page, "en", "320 en");
});

test("pencil badge: touch target at least 44 px, not a tab stop, tap opens the avatar page", async ({
  page,
}) => {
  await open(page);
  // Visual second target only: hidden from the accessibility tree, not in the tab order.
  const badge = main(page).locator(
    'a[href$="/account/avatar"][aria-hidden="true"]',
  );
  await expect(badge).toHaveAttribute("tabindex", "-1");
  const box = (await badge.boundingBox())!;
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

test("tab order through the rows; the danger zone opens on demand; focus returns after cancelling", async ({
  page,
}) => {
  await open(page);
  // The packaged app enables cooking and starter-copy preferences by default.
  // Wait for their asynchronous reads before traversing the actual DOM tab
  // order; the untouched starter-copy save button must not be a tab stop.
  const cooking = row(page, "Kochvorlieben bearbeiten");
  const starterCopy = main(page).getByRole("combobox", {
    name: "Beispielrezepte automatisch übernehmen",
    exact: true,
  });
  await expect(cooking).toBeEnabled();
  await expect(starterCopy).toBeEnabled();
  await expect(starterCopy).toHaveValue("ASK");
  await expect(
    main(page).getByRole("button", {
      name: "Einstellung speichern",
      exact: true,
    }),
  ).toBeDisabled();

  // Settings, preferences, personal security, then legal and danger zone.
  const stops = [
    ...ROWS.de.slice(0, 2).map(([title]) => [title, row(page, title)] as const),
    ["Kochvorlieben bearbeiten", cooking] as const,
    ["Beispielrezepte automatisch übernehmen", starterCopy] as const,
    [
      "Jausi-Sitzungen anzeigen",
      row(page, "Jausi-Sitzungen anzeigen"),
    ] as const,
    ...ROWS.de.slice(2).map(([title]) => [title, row(page, title)] as const),
  ];
  await stops[0]![1].focus();
  for (const [name, control] of stops) {
    await expect(control, name).toBeFocused();
    await page.keyboard.press("Tab");
  }
  const trigger = dangerTrigger(page);
  const start = deleteFinal(page);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(start).toHaveCount(0);
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  // Cancel at the password step (Escape, then the button): the focus returns to the button
  // that opened the steps (#100), which stays inside the danger zone.
  await start.click();
  await expect(page.locator("input[type=password]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await start.click();
  await page.getByRole("button", { name: "Abbrechen", exact: true }).click();
  await expect(start).toBeFocused();
});

test("offline: one status, avatar and delete disabled, sign out active", async ({
  page,
  context,
}) => {
  await open(page);
  await context.setOffline(true);
  const status = page.getByRole("status").filter({
    hasText:
      "Offline: Avatar ändern und Konto löschen sind gerade nicht möglich.",
  });
  await expect(status).toHaveCount(1);
  await expect(row(page, "Avatar ändern")).toBeVisible();
  await expect(row(page, "Avatar ändern")).toBeDisabled();
  await expect(dangerTrigger(page)).toBeDisabled();
  await expect(row(page, "Abmelden")).toBeEnabled();
  // Shown once per change, not repeated.
  await context.setOffline(false);
  await expect(status).toHaveCount(0);
  await context.setOffline(true);
  await expect(status).toHaveCount(1);
});

test("axe: danger zone closed and open, online and offline", async ({
  page,
  context,
}) => {
  await open(page);
  // Closed: all default rules, best practices included.
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await dangerTrigger(page).click();
  await expect(deleteFinal(page)).toBeVisible();
  for (const offline of [false, true]) {
    await context.setOffline(offline);
    if (offline) await expect(dangerTrigger(page)).toBeDisabled();
    const { violations } = await new AxeBuilder({ page })
      // One call: withTags and withRules would replace each other.
      .options({
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        rules: { "label-content-name-mismatch": { enabled: true } },
      })
      .analyze();
    expect(
      violations.map((v) => v.id),
      `open, offline=${offline}`,
    ).toEqual([]);
  }
});
