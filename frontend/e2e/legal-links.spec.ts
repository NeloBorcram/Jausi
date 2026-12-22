import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  accountMenuButton,
  chooseLanguage,
  headerBack,
  register,
  uniqueEmail,
} from "./helpers";

// Privacy and imprint links: signed out only in the footer (login, registration, the legal
// pages themselves); signed in only in the account menu and on the account page. The
// footer is not in the DOM when signed in.

type Lang = "de" | "en";

async function menuOf(page: Page, lang: Lang = "de"): Promise<Locator> {
  const id = await accountMenuButton(page, lang).getAttribute("aria-controls");
  return page.locator(`[id="${id}"]`);
}

const h1 = (page: Page) => page.getByRole("heading", { level: 1 });

const LEGAL = [
  { name: "Datenschutz", url: /\/privacy$/, title: "Datenschutzerklärung" },
  { name: "Impressum", url: /\/imprint$/, title: "Impressum" },
];

test("signed out: the footer leads to both pages and stays on them", async ({
  page,
}) => {
  const footer = page.getByRole("contentinfo");
  for (const path of ["/login", "/register", "/privacy", "/imprint"]) {
    await page.goto(path);
    for (const name of ["Datenschutz", "Impressum", "Über Jausi"])
      await expect(footer.getByRole("link", { name }), path).toBeVisible();
  }
  for (const { name, url, title } of LEGAL) {
    await page.goto("/login");
    await footer.getByRole("link", { name }).click();
    await expect(page).toHaveURL(url);
    await expect(h1(page)).toHaveText(title);
  }
});

test.describe("signed in", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("account menu: both links by keyboard, no footer there, back leads into the app", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    for (const { name, url, title } of LEGAL) {
      await page.goto("/pantry");
      await accountMenuButton(page).click();
      const link = (await menuOf(page)).getByRole("link", {
        name,
        exact: true,
      });
      await expect(link).toBeVisible();
      await link.focus();
      await expect(link).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(url);
      await expect(h1(page)).toHaveText(title);
      await expect(page.getByRole("contentinfo")).toHaveCount(0);

      await headerBack(page, "Konto").click();
      await expect(page).not.toHaveURL(url);
      await expect(accountMenuButton(page)).toBeVisible();
    }
  });

  test("account page: both links by keyboard", async ({ page }) => {
    await register(page, uniqueEmail());
    for (const { name, url, title } of LEGAL) {
      await page.goto("/account");
      const link = page
        .getByRole("main")
        .getByRole("link", { name, exact: true });
      await expect(link).toBeVisible();
      await link.focus();
      await expect(link).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(url);
      await expect(h1(page)).toHaveText(title);
    }
  });

  test("English: both links in the account menu and on the account page", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.goto("/account");
    await chooseLanguage(page, "English");
    const targets = { Privacy: "/privacy", "Legal notice": "/imprint" };
    for (const [name, href] of Object.entries(targets)) {
      const link = page
        .getByRole("main")
        .getByRole("link", { name, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", href);
    }
    await accountMenuButton(page, "en").click();
    const menu = await menuOf(page, "en");
    for (const [name, href] of Object.entries(targets)) {
      const link = menu.getByRole("link", { name, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", href);
    }
  });

  test("app pages have no footer and nothing covers the navigation bar", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    for (const path of ["/pantry", "/recipes", "/account", "/account/avatar"]) {
      await page.goto(path);
      await expect(h1(page), path).toBeVisible();
      await expect(page.getByRole("contentinfo"), path).toHaveCount(0);
      await expect(page.locator("footer.app-footer"), path).toHaveCount(0);
      if (path === "/account/avatar") continue;
      const bar = page.getByRole("navigation").filter({
        has: page.getByRole("link", { name: "Rezepte", exact: true }),
      });
      await expect(bar, path).toBeVisible();
      for (const name of ["Vorrat", "Rezepte"]) {
        const link = bar.getByRole("link", { name, exact: true });
        const covered = await link.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(
            r.left + r.width / 2,
            r.top + r.height / 2,
          );
          return !(hit === el || el.contains(hit));
        });
        expect(covered, `${path}: ${name} uncovered`).toBe(false);
      }
    }
  });
});
