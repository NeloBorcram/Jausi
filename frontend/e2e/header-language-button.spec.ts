import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  LANGUAGE_BUTTON,
  PASSWORD,
  chooseLanguage,
  languageButton,
  languageMenu,
  languageOption,
  register,
  uniqueEmail,
} from "./helpers";
import en from "../src/i18n/locales/en.json" with { type: "json" };

// #199 (UX rule D3): the language button "DE ▾" in the header, a disclosure button with a
// list of both languages. Order: … offline badge · DE ▾ · avatar.

type Box = { x: number; y: number; width: number; height: number };
const fmt = (b: Box) =>
  `x=${b.x.toFixed(0)}..${(b.x + b.width).toFixed(0)} y=${b.y.toFixed(0)}..${(b.y + b.height).toFixed(0)}`;
function overlap(a: Box, b: Box): boolean {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5
  );
}

async function expectClosed(page: Page) {
  await expect(languageButton(page)).toHaveAttribute("aria-expanded", "false");
  await expect(await languageMenu(page)).toBeHidden();
}
async function expectOpen(page: Page) {
  await expect(languageButton(page)).toHaveAttribute("aria-expanded", "true");
  await expect(await languageMenu(page)).toBeVisible();
}
async function expectButtonFocused(page: Page) {
  await expect(languageButton(page)).toBeFocused();
}

test.describe("name, menu and keyboard", () => {
  test("button name, aria and menu entries", async ({ page }) => {
    await page.goto("/login");
    const button = languageButton(page);
    await expect(button).toHaveAccessibleName(LANGUAGE_BUTTON.de);
    await expect(button).toContainText("DE");
    await expect(button).not.toHaveAttribute("role", "menu");
    await expect(page.locator('[role="menu"], [role="menuitem"]')).toHaveCount(
      0,
    );
    await expectClosed(page);

    await button.click();
    await expectOpen(page);
    const deutsch = await languageOption(page, "Deutsch");
    const english = await languageOption(page, "English");
    await expect(deutsch).toHaveAttribute("lang", "de");
    await expect(english).toHaveAttribute("lang", "en");
    await expect(deutsch).toHaveAttribute("aria-current", "true");
    expect(await english.getAttribute("aria-current")).not.toBe("true");
    for (const entry of [deutsch, english]) {
      const b = (await entry.boundingBox())!;
      expect(b.height, "entry height").toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(360);
    }
    // Right-aligned below the button, the header keeps its height.
    const menu = (await (await languageMenu(page)).boundingBox())!;
    const btn = (await button.boundingBox())!;
    expect(menu.y, "menu below the button").toBeGreaterThanOrEqual(
      btn.y + btn.height - 1,
    );
    expect(
      Math.abs(menu.x + menu.width - (btn.x + btn.width)),
      "right-aligned",
    ).toBeLessThanOrEqual(16);
    expect(menu.x + menu.width).toBeLessThanOrEqual(360);
  });

  test("Enter, Space, Escape, click outside, second click; focus returns", async ({
    page,
  }) => {
    await page.goto("/login");
    const button = languageButton(page);
    const header = (await page.getByRole("banner").boundingBox())!.height;

    // Tab reaches the button.
    let reached = false;
    for (let i = 0; i < 15 && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = await button.evaluate((el) => el === document.activeElement);
    }
    expect(reached, "button reachable with Tab").toBe(true);

    await page.keyboard.press("Enter");
    await expectOpen(page);
    expect((await page.getByRole("banner").boundingBox())!.height).toBeCloseTo(
      header,
      0,
    );
    await page.keyboard.press("Escape");
    await expectClosed(page);
    await expectButtonFocused(page);

    await page.keyboard.press(" ");
    await expectOpen(page);
    await page.keyboard.press("Escape");
    await expectClosed(page);
    await expectButtonFocused(page);

    await button.click();
    await expectOpen(page);
    await button.click();
    await expectClosed(page);

    await button.click();
    await page.getByRole("heading", { level: 1 }).click();
    await expectClosed(page);
  });

  test("hovering does not open the menu", async ({ page }) => {
    await page.goto("/login");
    await languageButton(page).hover();
    await page.waitForTimeout(400);
    await expectClosed(page);
  });

  test("hit area is at least 44 x 44", async ({ page }) => {
    await page.goto("/login");
    const b = (await languageButton(page).boundingBox())!;
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    const hits = await languageButton(page).evaluate(
      (el, [x, y]) =>
        [
          [x, y - 21.5],
          [x, y + 21.5],
          [x - 21.5, y],
          [x + 21.5, y],
        ].map(([px, py]) => {
          const hit = document.elementFromPoint(px, py);
          return !!hit && (el === hit || el.contains(hit));
        }),
      [cx, cy],
    );
    expect(hits, `hit area around ${fmt(b)}`).toEqual([true, true, true, true]);
  });
});

test("choosing keeps form input, no reload, closes and focuses the button", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse").fill("eingabe@example.org");
  await page.evaluate(
    () => ((window as unknown as { marker: number }).marker = 199),
  );
  const url = page.url();

  await languageButton(page).click();
  await (await languageOption(page, "English")).click();

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("Email address")).toHaveValue(
    "eingabe@example.org",
  );
  expect(
    await page.evaluate(
      () => (window as unknown as { marker?: number }).marker,
    ),
  ).toBe(199);
  expect(page.url()).toBe(url);
  await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.en);
  await expect(languageButton(page)).toContainText("EN");
  await expectClosed(page);
  await expectButtonFocused(page);

  await languageButton(page).click();
  await expect(await languageOption(page, "English")).toHaveAttribute(
    "aria-current",
    "true",
  );
});

test("choice stays after reload and after logout and login", async ({
  page,
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await chooseLanguage(page, "English");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.en);

  await page.goto("/account");
  await page.getByRole("button", { name: en.account.logout }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.en);

  await page.getByLabel(en.account.email).fill(email);
  await page.getByLabel(en.account.password, { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: en.account.login }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.en);
});

test("switching works offline when signed out", async ({ page, context }) => {
  await page.goto("/login");
  await context.setOffline(true);
  await expect(
    page.getByRole("banner").locator(".offline-badge"),
  ).toBeVisible();
  await chooseLanguage(page, "English");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.en);
});

test("switching works offline when signed in", async ({ page, context }) => {
  await register(page, uniqueEmail());
  await context.setOffline(true);
  await expect(
    page.getByRole("banner").locator(".offline-badge"),
  ).toBeVisible();
  await chooseLanguage(page, "English");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(languageButton(page)).toHaveAccessibleName(LANGUAGE_BUTTON.en);
});

// Layout matrix: header one line, same height on- and offline, nothing overlaps,
// no sideways scroll, order badge · DE · avatar; signed out below 600 px logo left.
const WIDTHS = [320, 344, 360, 390, 480, 768, 1280];

async function layoutProblems(
  page: Page,
  context: BrowserContext,
  path: string,
  width: number,
  signedIn: boolean,
): Promise<string[]> {
  const problems: string[] = [];
  const where = `${signedIn ? "in" : "out"} ${path} ${width}px`;
  await page.setViewportSize({ width, height: 740 });
  await context.setOffline(false);
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const banner = page.getByRole("banner");
  const online = (await banner.boundingBox())!.height;
  for (const offline of [false, true]) {
    await context.setOffline(offline);
    const state = `${where} ${offline ? "offline" : "online"}`;
    const badge = banner.locator(".offline-badge");
    if (offline) await expect(badge).toBeVisible();
    const header = (await banner.boundingBox())!;
    if (Math.abs(header.height - online) > 0.5)
      problems.push(`${state}: header ${online} -> ${header.height}`);
    const items: [string, Box][] = [
      ["logo", (await banner.locator(".brand").boundingBox())!],
    ];
    if (offline) items.push(["badge", (await badge.boundingBox())!]);
    items.push(["language", (await languageButton(page).boundingBox())!]);
    if (signedIn)
      items.push([
        "avatar",
        (await page.getByRole("link", { name: "Konto" }).boundingBox())!,
      ]);
    for (const [name, b] of items) {
      if (
        b.y < header.y - 0.5 ||
        b.y + b.height > header.y + header.height + 0.5
      )
        problems.push(
          `${state}: ${name} ${fmt(b)} outside header (two lines?)`,
        );
      if (b.x < -0.5 || b.x + b.width > width + 0.5)
        problems.push(`${state}: ${name} ${fmt(b)} outside viewport`);
    }
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++)
        if (overlap(items[i][1], items[j][1]))
          problems.push(`${state}: ${items[i][0]} overlaps ${items[j][0]}`);
    // Order from left to right as listed.
    for (let i = 1; i < items.length; i++)
      if (items[i][1].x < items[i - 1][1].x)
        problems.push(`${state}: ${items[i][0]} left of ${items[i - 1][0]}`);
    const scroll = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    if (scroll > 0) problems.push(`${state}: scrolls sideways by ${scroll}`);
    if (!signedIn && width < 600 && items[0][1].x > 16)
      problems.push(`${state}: logo not left (x=${items[0][1].x.toFixed(0)})`);
  }
  await context.setOffline(false);
  return problems;
}

test("layout signed out on /login and /register", async ({ page, context }) => {
  const problems: string[] = [];
  for (const path of ["/login", "/register"])
    for (const width of WIDTHS)
      problems.push(
        ...(await layoutProblems(page, context, path, width, false)),
      );
  expect(problems).toEqual([]);
});

test("layout signed in on /pantry", async ({ page, context }) => {
  await register(page, uniqueEmail());
  const problems: string[] = [];
  for (const width of WIDTHS)
    problems.push(
      ...(await layoutProblems(page, context, "/pantry", width, true)),
    );
  expect(problems).toEqual([]);
});

test("axe: no violations, label-content-name-mismatch included", async ({
  page,
}) => {
  const scan = async (where: string) => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .options({ rules: { "label-content-name-mismatch": { enabled: true } } })
      .analyze();
    expect(
      violations.map((v) => `${v.id}: ${v.help}`),
      where,
    ).toEqual([]);
  };
  await page.goto("/login");
  await scan("login closed");
  await languageButton(page).click();
  await scan("login open");
  await register(page, uniqueEmail());
  await scan("pantry closed");
  await languageButton(page).click();
  await scan("pantry open");
});
