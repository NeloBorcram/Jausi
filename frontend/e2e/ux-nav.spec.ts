import { expect, test, type Locator, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// UX package H: on phones the main navigation is a bottom bar (Vorrat, Rezepte) and the
// account is an icon at the top right; on desktop the navigation stays at the top.

const MIN_TARGET_PX = 44;
const PHONE = { width: 360, height: 740 };
const DESKTOP = { width: 1280, height: 800 };

/** The navigation landmark that holds the two main destinations. */
function mainNav(page: Page): Locator {
  return page
    .getByRole("navigation")
    .filter({ has: page.getByRole("link", { name: "Rezepte", exact: true }) });
}

function account(page: Page): Locator {
  // Single link, in the header and outside the main navigation.
  return page
    .getByRole("banner")
    .getByRole("link", { name: "Konto", exact: true });
}

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  expect(b, "element has a layout box").not.toBeNull();
  return b!;
}

/** True when the element is the topmost one at its centre (nothing covers it). */
async function isUncovered(locator: Locator): Promise<boolean> {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    return hit !== null && el.contains(hit);
  });
}

test.describe("phone 360 x 740", () => {
  test.use({ viewport: PHONE });

  test("signed in: bottom bar with Vorrat and Rezepte, icon plus text, named landmark", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const nav = mainNav(page);
    await expect(nav).toHaveCount(1);
    await expect(nav).toHaveAccessibleName("Hauptnavigation");
    const pantry = nav.getByRole("link", { name: "Vorrat", exact: true });
    const recipes = nav.getByRole("link", { name: "Rezepte", exact: true });
    await expect(pantry).toBeVisible();
    await expect(recipes).toBeVisible();
    // Each item has an icon next to the text.
    await expect(pantry.locator("svg, img")).toHaveCount(1);
    await expect(recipes.locator("svg, img")).toHaveCount(1);
    // The old label is gone.
    await expect(page.getByRole("link", { name: "Archiv" })).toHaveCount(0);

    // The bar sits at the bottom edge of the viewport, below the page content.
    const bar = await box(nav);
    expect(bar.y + bar.height).toBeGreaterThan(PHONE.height - 2);
    expect(bar.y).toBeGreaterThan(PHONE.height / 2);
  });

  test("bottom bar items are at least 44 px high and wide", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    for (const name of ["Vorrat", "Rezepte"]) {
      const b = await box(
        mainNav(page).getByRole("link", { name, exact: true }),
      );
      expect(b.height, `${name} height`).toBeGreaterThanOrEqual(MIN_TARGET_PX);
      expect(b.width, `${name} width`).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    }
  });

  test("the current page is marked with aria-current=page and navigation works", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const nav = mainNav(page);
    const pantry = nav.getByRole("link", { name: "Vorrat", exact: true });
    const recipes = nav.getByRole("link", { name: "Rezepte", exact: true });
    await expect(pantry).toHaveAttribute("aria-current", "page");
    await expect(recipes).not.toHaveAttribute("aria-current", "page");

    await recipes.click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(recipes).toHaveAttribute("aria-current", "page");
    await expect(pantry).not.toHaveAttribute("aria-current", "page");

    await pantry.click();
    await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
    await expect(pantry).toHaveAttribute("aria-current", "page");
  });

  test("Rezepte stays highlighted on a recipe sub page", async ({ page }) => {
    await register(page, uniqueEmail());
    const nav = mainNav(page);
    const pantry = nav.getByRole("link", { name: "Vorrat", exact: true });
    const recipes = nav.getByRole("link", { name: "Rezepte", exact: true });
    const background = (link: Locator) =>
      link.evaluate((el) => getComputedStyle(el).backgroundColor);

    await recipes.click();
    await expect(page).toHaveURL(/\/recipes$/);
    // The pointer must not rest on a link while colours are compared.
    await page.mouse.move(0, PHONE.height / 2);
    const marked = await background(recipes);
    expect(await background(pantry)).not.toBe(marked);

    await page.goto("/recipes/new");
    await expect(page.getByLabel("Name", { exact: true })).toBeVisible();

    await expect(recipes).toHaveCSS("background-color", marked);
    await expect(pantry).not.toHaveCSS("background-color", marked);
  });

  test("account is an icon at the top right named Konto with the first letter of the e-mail", async ({
    page,
  }) => {
    const email = `Emil-${Date.now()}@example.org`;
    await register(page, email);
    const icon = account(page);
    await expect(icon).toHaveCount(1);
    await expect(icon).toBeVisible();
    await expect(icon).toHaveText("E");
    const b = await box(icon);
    expect(b.y, "in the header, not in the bottom bar").toBeLessThan(100);
    expect(b.x + b.width, "right-aligned").toBeGreaterThan(PHONE.width - 40);
    expect(b.width).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    expect(b.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    // Not part of the bottom bar.
    await expect(
      mainNav(page).getByRole("link", { name: "Konto" }),
    ).toHaveCount(0);

    await icon.click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(
      page.getByRole("heading", { name: "Konto", exact: true }),
    ).toBeVisible();
  });

  test("signed out: no bottom bar and no account icon", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
    await expect(mainNav(page)).toHaveCount(0);
    await expect(account(page)).toHaveCount(0);
    // Nothing is fixed at the bottom edge.
    const bottomBars = await page.evaluate(
      (height) =>
        [...document.querySelectorAll("nav")].filter((n) => {
          const r = n.getBoundingClientRect();
          return (
            getComputedStyle(n).position === "fixed" && r.bottom >= height - 2
          );
        }).length,
      PHONE.height,
    );
    expect(bottomBars).toBe(0);
  });

  test("signed in: no login or register links", async ({ page }) => {
    await register(page, uniqueEmail());
    await expect(page.getByRole("link", { name: "Anmelden" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Konto anlegen" })).toHaveCount(
      0,
    );
  });

  test("the bar does not cover content: the last element of a long page stays reachable", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.goto("/recipes/new");
    const save = page.getByRole("button", { name: "Speichern" });
    await save.scrollIntoViewIfNeeded();
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    await expect(save).toBeVisible();
    expect(await isUncovered(save), "Speichern is not under the bar").toBe(
      true,
    );
    const bar = await box(mainNav(page));
    const b = await box(save);
    expect(b.y + b.height).toBeLessThanOrEqual(bar.y + 0.5);
  });

  test("signed in: no footer and no legal links on the app pages", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    for (const path of ["/pantry", "/recipes", "/recipes/new", "/privacy"]) {
      await page.goto(path);
      await expect(account(page)).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect
        .soft(page.getByRole("contentinfo"), path)
        .toHaveCount(0, { timeout: 500 });
      for (const name of ["Datenschutz", "Impressum"]) {
        await expect
          .soft(page.getByRole("link", { name, exact: true }), path)
          .toHaveCount(0, { timeout: 500 });
      }
    }
  });

  for (const [name, path, heading] of [
    ["Datenschutz", /\/privacy$/, "Datenschutzerklärung"],
    ["Impressum", /\/imprint$/, "Impressum"],
  ] as const) {
    test(`signed in: ${name} is two taps away through the account page`, async ({
      page,
    }) => {
      await register(page, uniqueEmail());
      await account(page).click();
      const section = page.getByRole("region", { name: "Rechtliches" });
      await expect(
        section.getByRole("heading", { name: "Rechtliches" }),
      ).toBeVisible();
      const link = section.getByRole("link", { name, exact: true });
      await link.scrollIntoViewIfNeeded();
      expect(await isUncovered(link), `${name} not covered`).toBe(true);
      const b = await box(link);
      expect(b.height, `${name} height`).toBeGreaterThanOrEqual(MIN_TARGET_PX);
      await link.click();
      await expect(page).toHaveURL(path);
      await expect(
        page.getByRole("heading", { level: 1, name: heading }),
      ).toBeVisible();
    });
  }

  test("signed out: the footer keeps both legal links on every page", async ({
    page,
  }) => {
    for (const path of [
      "/login",
      "/register",
      "/privacy",
      "/imprint",
      "/gibt-es-nicht",
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      for (const name of ["Datenschutz", "Impressum"]) {
        await expect(
          page.getByRole("contentinfo").getByRole("link", { name }),
          path,
        ).toBeVisible();
      }
    }
  });

  test("the bar respects the safe area at the bottom", async ({ page }) => {
    await register(page, uniqueEmail());
    // env(safe-area-inset-bottom) is 0 in the test browser, so check the shipped CSS.
    const css = await page.evaluate(async () => {
      const hrefs = [
        ...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
      ].map((l) => l.href);
      const texts = await Promise.all(
        hrefs.map((h) => fetch(h).then((r) => r.text())),
      );
      return texts.join("\n");
    });
    expect(css).toContain("safe-area-inset-bottom");
    // The viewport meta lets the page extend under the system bar.
    const viewport = await page
      .locator('meta[name="viewport"]')
      .getAttribute("content");
    expect(viewport).toContain("viewport-fit=cover");
  });
});

test.describe("desktop 1280 x 800", () => {
  test.use({ viewport: DESKTOP });

  test("navigation stays at the top with Vorrat and Rezepte, account icon at the right", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const nav = mainNav(page);
    await expect(nav).toHaveCount(1);
    await expect(nav).toHaveAccessibleName("Hauptnavigation");
    const pantry = nav.getByRole("link", { name: "Vorrat", exact: true });
    const recipes = nav.getByRole("link", { name: "Rezepte", exact: true });
    await expect(pantry).toBeVisible();
    await expect(recipes).toBeVisible();
    await expect(pantry).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: "Archiv" })).toHaveCount(0);

    const bar = await box(nav);
    expect(bar.y + bar.height, "navigation is in the header").toBeLessThan(150);
    const icon = account(page);
    await expect(icon).toHaveCount(1);
    const b = await box(icon);
    expect(b.y).toBeLessThan(150);
    expect(b.x + b.width).toBeGreaterThan(DESKTOP.width - 120);
    expect(b.width).toBeGreaterThanOrEqual(MIN_TARGET_PX);

    await recipes.click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(recipes).toHaveAttribute("aria-current", "page");
  });

  test("signed out: no main navigation and no account icon", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
    await expect(mainNav(page)).toHaveCount(0);
    await expect(account(page)).toHaveCount(0);
  });
});

// Signed-out header: the login and register pages show only the logo (and the language
// button, #199), the other pages
// add one link "Anmelden" at the right of the logo row.
const FORM_PAGES = [
  ["/login", "Anmelden"],
  ["/register", "Konto anlegen"],
] as const;
const OTHER_PAGES = [
  ["/privacy", "Datenschutzerklärung"],
  ["/imprint", "Impressum"],
  ["/gibt-es-nicht", "Seite nicht gefunden"],
] as const;

function brand(page: Page): Locator {
  return page.getByRole("banner").getByRole("link", { name: "Jausi" });
}

for (const [label, viewport] of [
  ["phone 360 x 740", PHONE],
  ["tablet 768 x 1024", { width: 768, height: 1024 }],
  ["desktop 1280 x 800", DESKTOP],
] as const) {
  test.describe(`signed-out header, ${label}`, () => {
    test.use({ viewport });

    for (const [path, heading] of FORM_PAGES) {
      test(`${path} shows only the logo`, async ({ page }) => {
        await page.goto(path);
        await expect(
          page.getByRole("heading", { level: 1, name: heading }),
        ).toBeVisible();
        await expect(brand(page)).toBeVisible();
        const banner = page.getByRole("banner");
        await expect(banner.getByRole("link")).toHaveCount(1);
        // Besides the logo only the language button (#199).
        await expect(banner.getByRole("button")).toHaveCount(1);
        await expect(
          banner.getByRole("button", { name: "DE – Sprache: Deutsch" }),
        ).toBeVisible();
        if (viewport.width >= 768) {
          const b = await box(brand(page));
          const offset = b.x + b.width / 2 - viewport.width / 2;
          expect(Math.abs(offset), "logo centered").toBeLessThanOrEqual(8);
        }
      });
    }

    for (const [path, heading] of OTHER_PAGES) {
      test(`${path} has one link "Anmelden" right of the logo`, async ({
        page,
      }) => {
        await page.goto(path);
        await expect(
          page.getByRole("heading", { level: 1, name: heading }),
        ).toBeVisible();
        const banner = page.getByRole("banner");
        await expect(banner.getByRole("link")).toHaveText([
          "Jausi",
          "Anmelden",
        ]);
        const link = banner.getByRole("link", {
          name: "Anmelden",
          exact: true,
        });
        const logo = await box(brand(page));
        const b = await box(link);
        expect(b.y, "same row as the logo").toBeLessThan(logo.y + logo.height);
        expect(logo.y).toBeLessThan(b.y + b.height);
        expect(b.x, "right of the logo").toBeGreaterThan(logo.x + logo.width);
        expect(viewport.width - (b.x + b.width), "at the right").toBeLessThan(
          viewport.width >= 1024 ? 180 : 40,
        );
        expect(b.height, "target height").toBeGreaterThanOrEqual(MIN_TARGET_PX);
        await link.click();
        await expect(page).toHaveURL(/\/login$/);
      });
    }
  });
}

// Session state unknown and no e-mail remembered (fresh browser, server unavailable: /api/** answers 503):
// the main destinations stay reachable; login and register links stay hidden.
const UNAVAILABLE = { error: { code: "UNKNOWN", fields: [] } };

async function openWithUnknownSession(page: Page): Promise<void> {
  // The whole server is unavailable: every API request answers 503.
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 503, json: UNAVAILABLE }),
  );
  await Promise.all([page.waitForResponse("**/api/session"), page.goto("/")]);
}

for (const [label, viewport] of [
  ["desktop 1280 x 800", DESKTOP],
  ["phone 390 x 844", { width: 390, height: 844 }],
] as const) {
  test.describe(`session unknown, ${label}`, () => {
    test.use({ viewport });

    test("navigation shows Vorrat and Rezepte while the session is unknown", async ({
      page,
    }) => {
      await openWithUnknownSession(page);
      const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
      await expect(
        nav.getByRole("link", { name: "Vorrat", exact: true }),
      ).toBeVisible();
      await expect(
        nav.getByRole("link", { name: "Rezepte", exact: true }),
      ).toBeVisible();
      await expect(nav.getByRole("link", { name: "Anmelden" })).toHaveCount(0);
      await expect(
        nav.getByRole("link", { name: "Konto anlegen" }),
      ).toHaveCount(0);
    });

    // US-31 AK 2: without a known account nobody can use the account page instead.
    test("the legal links stay in the footer while no account is known", async ({
      page,
    }) => {
      await openWithUnknownSession(page);
      for (const name of ["Datenschutz", "Impressum"]) {
        await expect(
          page.getByRole("contentinfo").getByRole("link", { name }),
        ).toBeVisible();
      }
    });
  });
}
