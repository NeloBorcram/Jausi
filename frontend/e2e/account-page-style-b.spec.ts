import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { chooseLanguage, register, uniqueEmail } from "./helpers";

// #173: account page in style B, offline hints and error messages (UX 11.12.2026).

type Lang = "de" | "en";
const T = {
  settings: { de: "Einstellungen", en: "Settings" },
  changeAvatar: { de: "Avatar ändern", en: "Change avatar" },
  signOut: { de: "Abmelden", en: "Sign out" },
  dangerTrigger: { de: "Konto löschen …", en: "Delete account …" },
  deleteFinal: {
    de: "Konto endgültig löschen",
    en: "Delete account permanently",
  },
  offline: {
    de: "Offline: Avatar ändern und Konto löschen sind gerade nicht möglich.",
    en: "Offline: Changing your avatar and deleting your account aren’t possible right now.",
  },
  deleteFailed: {
    de: "Konto konnte nicht gelöscht werden. Bitte später erneut versuchen.",
    en: "Your account couldn’t be deleted. Please try again later.",
  },
} as const;

async function open(page: Page, lang: Lang, email = uniqueEmail()) {
  await register(page, email);
  if (lang === "en") await chooseLanguage(page, "English");
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  return email;
}
const trigger = (page: Page, lang: Lang) =>
  page.getByRole("button", { name: T.dangerTrigger[lang], exact: true });

test.describe("#173 account page", () => {
  for (const lang of ["de", "en"] as const) {
    test(`head, settings card and collapsed danger zone (${lang})`, async ({
      page,
    }) => {
      const email = await open(page, lang);
      const mail = page.getByRole("main").getByText(email, { exact: true });
      await expect(mail).toBeVisible();
      const head = await mail.evaluate((el) => {
        const s = getComputedStyle(el);
        let bg = "";
        for (let e: Element | null = el; e; e = e.parentElement) {
          const c = getComputedStyle(e).backgroundColor;
          if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") {
            bg = c;
            break;
          }
        }
        return { color: s.color, bg };
      });
      expect(head.color).toBe("rgb(255, 255, 255)");
      expect(head.bg).toBe("rgb(107, 76, 154)");
      const avatar = page
        .getByRole("main")
        .locator("img, [class*='avatar']")
        .first();
      const ab = (await avatar.boundingBox())!;
      expect(ab.width).toBeGreaterThanOrEqual(80);
      expect(ab.width).toBeLessThanOrEqual(96);

      await expect(
        page.getByRole("heading", { name: T.settings[lang], exact: true }),
      ).toBeVisible();
      for (const name of [T.changeAvatar[lang], T.signOut[lang]]) {
        const el = page
          .getByRole("main")
          .getByRole("button", { name, exact: true })
          .or(page.getByRole("main").getByRole("link", { name, exact: true }));
        await expect(el).toHaveCount(1);
        expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      }
      const t = trigger(page, lang);
      await expect(t).toHaveAttribute("aria-expanded", "false");
      await expect(
        page.getByRole("button", { name: T.deleteFinal[lang], exact: true }),
      ).toHaveCount(0);
      await t.click();
      await expect(t).toHaveAttribute("aria-expanded", "true");
      await expect(
        page.getByRole("button", { name: T.deleteFinal[lang], exact: true }),
      ).toBeVisible();
    });
  }

  for (const [width, max] of [
    [320, 288],
    [390, 358],
    [768, 560],
    [1280, 560],
  ] as const) {
    test(`column width at ${width} px, long email without scroll`, async ({
      page,
    }) => {
      const email = `sehr-lange-adresse-fuer-den-umbruchtest-${Date.now().toString().slice(-7)}@beispiel-domain.example.org`;
      await open(page, "de", email);
      await page.setViewportSize({ width, height: 720 });
      const card = page
        .getByRole("heading", { name: T.settings.de })
        .locator("xpath=ancestor::*[self::section or self::div][1]");
      const b = (await card.boundingBox())!;
      if (width <= 390) expect(Math.round(b.width)).toBe(max);
      else {
        expect(Math.round(b.width)).toBe(max);
        expect(Math.round(b.x + b.width / 2)).toBe(width / 2);
      }
      await expect(page.getByRole("main").getByText(email)).toBeVisible();
      const sw = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(sw).toBe(true);
    });
  }

  test("zoom 200 % (640x360): no horizontal scroll", async ({ page }) => {
    await open(page, "de");
    await page.setViewportSize({ width: 640, height: 360 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
});

test.describe("#173 account page offline", () => {
  for (const lang of ["de", "en"] as const) {
    test(`status above the settings card, avatar and delete disabled, sign out active (${lang})`, async ({
      page,
      context,
    }) => {
      await open(page, lang);
      await context.setOffline(true);
      const status = page
        .getByRole("status")
        .filter({ hasText: T.offline[lang] });
      await expect(status).toHaveCount(1);
      const settings = page.getByRole("heading", { name: T.settings[lang] });
      expect((await status.boundingBox())!.y).toBeLessThan(
        (await settings.boundingBox())!.y,
      );
      const change = page
        .getByRole("main")
        .getByRole("button", { name: T.changeAvatar[lang] });
      await expect(change).toBeVisible();
      await expect(change).toBeDisabled();
      await expect(trigger(page, lang)).toBeDisabled();
      await expect(
        page
          .getByRole("main")
          .getByRole("button", { name: T.signOut[lang], exact: true }),
      ).toBeEnabled();
      // Shown once per change, not repeated.
      await context.setOffline(false);
      await expect(status).toHaveCount(0);
      await context.setOffline(true);
      await expect(status).toHaveCount(1);
    });
  }
});

test.describe("#173 deleting fails", () => {
  for (const lang of ["de", "en"] as const) {
    test(`alert in the dialog above its buttons (${lang})`, async ({
      page,
    }) => {
      await open(page, lang);
      await page.route("**/api/account", (route) =>
        route.request().method() === "DELETE"
          ? route.fulfill({ status: 500, body: "" })
          : route.continue(),
      );
      await trigger(page, lang).click();
      await page
        .getByRole("button", { name: T.deleteFinal[lang], exact: true })
        .click();
      await page
        .getByLabel(
          lang === "de"
            ? "Passwort zur Bestätigung eingeben"
            : "Enter your password to confirm",
        )
        .fill("e2e-Passwort-123");
      await page
        .getByRole("button", { name: lang === "de" ? "Weiter" : "Continue" })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByRole("button", {
          name:
            lang === "de"
              ? /endgültig löschen/
              : "Yes, delete my account for good",
        })
        .click();
      const alert = dialog.getByRole("alert");
      await expect(alert).toHaveText(T.deleteFailed[lang]);
      const firstButton = dialog.getByRole("button").first();
      expect((await alert.boundingBox())!.y).toBeLessThan(
        (await firstButton.boundingBox())!.y,
      );
    });
  }
});

test.describe("#173 account page axe", () => {
  for (const lang of ["de", "en"] as const) {
    test(`danger zone closed and open, online and offline (${lang})`, async ({
      page,
      context,
    }) => {
      await open(page, lang);
      for (const offline of [false, true]) {
        await context.setOffline(offline);
        for (const expanded of [false, true]) {
          if (expanded && !offline) await trigger(page, lang).click();
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .withRules(["label-content-name-mismatch"])
            .analyze();
          expect(
            violations.map((v) => v.id),
            `offline=${offline} open=${expanded}`,
          ).toEqual([]);
        }
      }
    });
  }
});
