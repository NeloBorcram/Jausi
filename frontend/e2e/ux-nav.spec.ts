import { expect, test, type Locator, type Page } from "@playwright/test";
import { accountMenuButton, register, uniqueEmail } from "./helpers";

// UX package H: on phones the main navigation is a bottom bar (Vorrat, Rezepte) and the
// account is an icon at the top right; on desktop the navigation stays at the top. The account
// icon and its menu: account-menu.spec.ts, the legal links: legal-links.spec.ts.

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
  // Single avatar button (#173), in the header and outside the main navigation.
  return accountMenuButton(page);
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

  test("bottom bar: Vorrat and Rezepte with icon and text, at least 44 px, current page marked, also on sub pages", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const nav = mainNav(page);
    await expect(nav).toHaveCount(1);
    await expect(nav).toHaveAccessibleName("Hauptnavigation");
    const pantry = nav.getByRole("link", { name: "Vorrat", exact: true });
    const recipes = nav.getByRole("link", { name: "Rezepte", exact: true });
    for (const link of [pantry, recipes]) {
      await expect(link).toBeVisible();
      // Each item has an icon next to the text.
      await expect(link.locator("svg, img")).toHaveCount(1);
      const b = await box(link);
      expect(b.height, "item height").toBeGreaterThanOrEqual(MIN_TARGET_PX);
      expect(b.width, "item width").toBeGreaterThanOrEqual(MIN_TARGET_PX);
    }
    // The bar sits at the bottom edge of the viewport, below the page content.
    const bar = await box(nav);
    expect(bar.y + bar.height).toBeGreaterThan(PHONE.height - 2);
    expect(bar.y).toBeGreaterThan(PHONE.height / 2);
    // env(safe-area-inset-bottom) is 0 in the test browser, so check the shipped CSS and that
    // the page extends under the system bar.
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
    expect(
      await page.locator('meta[name="viewport"]').getAttribute("content"),
    ).toContain("viewport-fit=cover");

    await expect(pantry).toHaveAttribute("aria-current", "page");
    await expect(recipes).not.toHaveAttribute("aria-current", "page");
    await recipes.click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(recipes).toHaveAttribute("aria-current", "page");
    await expect(pantry).not.toHaveAttribute("aria-current", "page");

    // The mark is visible and stays on a recipe sub page.
    const background = (link: Locator) =>
      link.evaluate((el) => getComputedStyle(el).backgroundColor);
    // The pointer must not rest on a link while colours are compared.
    await page.mouse.move(0, PHONE.height / 2);
    const marked = await background(recipes);
    expect(await background(pantry)).not.toBe(marked);
    await page.goto("/recipes/new");
    await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
    await expect(recipes).toHaveCSS("background-color", marked);
    await expect(pantry).not.toHaveCSS("background-color", marked);

    await pantry.click();
    await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
    await expect(pantry).toHaveAttribute("aria-current", "page");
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

const SIGNED_OUT_VIEWPORTS = [
  PHONE,
  { width: 768, height: 1024 },
  DESKTOP,
] as const;

test("signed out: /login and /register show only the logo and the language button", async ({
  page,
}) => {
  for (const viewport of SIGNED_OUT_VIEWPORTS) {
    await page.setViewportSize(viewport);
    for (const [path, heading] of FORM_PAGES) {
      const what = `${path} at ${viewport.width} px`;
      await page.goto(path);
      await expect(
        page.getByRole("heading", { level: 1, name: heading }),
      ).toBeVisible();
      await expect(brand(page), what).toBeVisible();
      await expect(mainNav(page), what).toHaveCount(0);
      const banner = page.getByRole("banner");
      await expect(banner.getByRole("link"), what).toHaveCount(1);
      // No account icon: besides the logo only the language button (#199).
      await expect(banner.getByRole("button"), what).toHaveCount(1);
      await expect(
        banner.getByRole("button", { name: "DE – Sprache: Deutsch" }),
        what,
      ).toBeVisible();
      if (viewport.width >= 768) {
        const b = await box(brand(page));
        const offset = b.x + b.width / 2 - viewport.width / 2;
        expect(Math.abs(offset), `${what}: logo centered`).toBeLessThanOrEqual(
          8,
        );
      }
    }
  }
});

test('signed out: the other pages have one link "Anmelden" right of the logo and no account icon', async ({
  page,
}) => {
  for (const viewport of SIGNED_OUT_VIEWPORTS) {
    await page.setViewportSize(viewport);
    for (const [path, heading] of OTHER_PAGES) {
      const what = `${path} at ${viewport.width} px`;
      await page.goto(path);
      await expect(
        page.getByRole("heading", { level: 1, name: heading }),
      ).toBeVisible();
      const banner = page.getByRole("banner");
      await expect(banner.getByRole("link"), what).toHaveText([
        "Jausi",
        "Anmelden",
      ]);
      await expect(account(page), what).toHaveCount(0);
      const link = banner.getByRole("link", { name: "Anmelden", exact: true });
      const logo = await box(brand(page));
      const b = await box(link);
      expect(b.y, `${what}: same row as the logo`).toBeLessThan(
        logo.y + logo.height,
      );
      expect(logo.y, what).toBeLessThan(b.y + b.height);
      expect(b.x, `${what}: right of the logo`).toBeGreaterThan(
        logo.x + logo.width,
      );
      expect(
        viewport.width - (b.x + b.width),
        `${what}: at the right`,
      ).toBeLessThan(viewport.width >= 1024 ? 180 : 40);
      expect(b.height, `${what}: target height`).toBeGreaterThanOrEqual(
        MIN_TARGET_PX,
      );
      await link.click();
      await expect(page).toHaveURL(/\/login$/);
    }
  }
});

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

// US-31 AK 2: without a known account nobody can use the account page for the legal links.
test("session unknown: Vorrat and Rezepte and the legal links in the footer stay reachable (US-31 AK 2)", async ({
  page,
}) => {
  for (const viewport of [DESKTOP, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await openWithUnknownSession(page);
    const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
    for (const name of ["Vorrat", "Rezepte"])
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    for (const name of ["Anmelden", "Konto anlegen"])
      await expect(nav.getByRole("link", { name })).toHaveCount(0);
    for (const name of ["Datenschutz", "Impressum"])
      await expect(
        page.getByRole("contentinfo").getByRole("link", { name }),
      ).toBeVisible();
  }
});
