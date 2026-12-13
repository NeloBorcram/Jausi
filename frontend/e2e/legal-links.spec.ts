import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  accountMenuButton,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";

// Privacy and imprint links: signed out only in the footer (login, registration, the legal
// pages themselves); signed in only in the account menu and on the account page. The
// footer is not in the DOM when signed in.

type Lang = "de" | "en";
const NAMES = {
  de: { privacy: "Datenschutz", imprint: "Impressum", menu: "Konto-Menü" },
  en: { privacy: "Privacy", imprint: "Legal notice", menu: "Account menu" },
} as const;
const TARGETS = { privacy: /\/privacy$/, imprint: /\/imprint$/ } as const;
const KEYS = ["privacy", "imprint"] as const;
const VIEWPORTS = [
  { name: "phone 360", width: 360, height: 740 },
  { name: "desktop", width: 1280, height: 800 },
];

async function menuOf(page: Page, lang: Lang): Promise<Locator> {
  const id = await accountMenuButton(page, lang).getAttribute("aria-controls");
  return page.locator(`[id="${id}"]`);
}

async function signedIn(page: Page, lang: Lang) {
  await register(page, uniqueEmail());
  if (lang === "en") await chooseLanguage(page, "English");
}

test.describe("signed out: footer with both links", () => {
  for (const path of ["/login", "/register"]) {
    test(`${path} shows the footer with Datenschutz and Impressum`, async ({
      page,
    }) => {
      await page.goto(path);
      const footer = page.getByRole("contentinfo");
      await expect(footer).toBeVisible();
      for (const name of ["Datenschutz", "Impressum"]) {
        await expect(footer.getByRole("link", { name })).toBeVisible();
      }
    });
  }

  test("the legal pages keep the footer while signed out", async ({ page }) => {
    for (const path of ["/privacy", "/imprint"]) {
      await page.goto(path);
      await expect(
        page.getByRole("contentinfo").getByRole("link", { name: "Impressum" }),
        path,
      ).toBeVisible();
    }
  });
});

test.describe("signed in: no footer", () => {
  test("/pantry, /recipes, /account and the avatar page have no footer in the DOM", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    for (const path of ["/pantry", "/recipes", "/account", "/account/avatar"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
      await expect(page.getByRole("contentinfo"), path).toHaveCount(0);
      await expect(page.locator("footer.app-footer"), path).toHaveCount(0);
    }
  });

  test("the legal pages have no footer either; the way back leads into the app", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.goto("/pantry");
    const menu = await (async () => {
      await accountMenuButton(page).click();
      return menuOf(page, "de");
    })();
    await menu.getByRole("link", { name: "Impressum", exact: true }).click();
    await expect(page).toHaveURL(/\/imprint$/);
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
    const back = page
      .getByRole("banner")
      .getByRole("link", { name: /^Zurück/ });
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).not.toHaveURL(/\/imprint$/);
    await expect(accountMenuButton(page)).toBeVisible();
  });
});

for (const vp of VIEWPORTS) {
  for (const lang of ["de", "en"] as const) {
    test.describe(`signed in, ${vp.name}, ${lang}`, () => {
      test.use({ viewport: { width: vp.width, height: vp.height } });

      for (const key of KEYS) {
        test(`${key} in the account menu: visible, reachable by keyboard, correct target`, async ({
          page,
        }) => {
          await signedIn(page, lang);
          await accountMenuButton(page, lang).click();
          const menu = await menuOf(page, lang);
          const link = menu.getByRole("link", {
            name: NAMES[lang][key],
            exact: true,
          });
          await expect(link).toBeVisible();
          await link.focus();
          await expect(link).toBeFocused();
          await page.keyboard.press("Enter");
          await expect(page).toHaveURL(TARGETS[key]);
          await expect(page.getByRole("contentinfo")).toHaveCount(0);
        });

        test(`${key} on the account page: link with the correct target, keyboard`, async ({
          page,
        }) => {
          await signedIn(page, lang);
          await page.goto("/account");
          const link = page
            .getByRole("main")
            .getByRole("link", { name: NAMES[lang][key], exact: true });
          await expect(link).toBeVisible();
          await link.focus();
          await expect(link).toBeFocused();
          await page.keyboard.press("Enter");
          await expect(page).toHaveURL(TARGETS[key]);
        });
      }
    });
  }
}

test.describe("phone: bottom of the page", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("nothing covers the navigation bar on /pantry, /recipes and /account", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    for (const path of ["/pantry", "/recipes", "/account"]) {
      await page.goto(path);
      const bar = page
        .getByRole("navigation")
        .filter({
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
      await expect(page.getByRole("contentinfo"), path).toHaveCount(0);
    }
  });
});
