import { expect, test, type Page } from "@playwright/test";
import {
  applyButton,
  AVATAR_UI,
  chooseLanguage,
  openAvatarPage,
  pickWithMouse,
  register,
  uniqueEmail,
} from "./helpers";

// #174 follow-ups from the UX check: no layout jump when the status message goes away, the
// save error stays until the person acts. (Escape is already covered in avatar-preview.spec.ts.)

type Lang = "de" | "en";
const LANGS: Lang[] = ["de"];
const WIDTHS = [320, 1280];

async function freshOnAvatarPage(page: Page, lang: Lang) {
  await page.clock.install();
  await register(page, uniqueEmail());
  if (lang === "en") await chooseLanguage(page, "English");
  await openAvatarPage(page, lang);
}

async function tops(page: Page) {
  return page.evaluate(() => ({
    h1: document.querySelector("main h1")!.getBoundingClientRect().y,
    card: document.querySelector(".account-head")!.getBoundingClientRect().y,
  }));
}

test.describe("status message does not move the page", () => {
  for (const lang of LANGS) {
    for (const width of WIDTHS) {
      test(`${lang} ${width}px: heading and first card keep their y when the message goes`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await freshOnAvatarPage(page, lang);
        await pickWithMouse(page, "Apfi");
        await applyButton(page, lang).click();
        await expect(page).toHaveURL(/\/account$/);
        const status = page
          .getByRole("status")
          .filter({ hasText: AVATAR_UI[lang].saved });
        await expect(status).toBeVisible();
        const before = await tops(page);
        await page.clock.fastForward(10_000);
        await expect(status).toBeHidden();
        const after = await tops(page);
        expect(after.h1 - before.h1, "heading y change").toBe(0);
        expect(after.card - before.card, "first card y change").toBe(0);
      });
    }
  }
});

test.describe("save error stays", () => {
  for (const lang of LANGS) {
    test(`${lang}: error stays after 6 s, goes on choosing, apply is active again`, async ({
      page,
    }) => {
      await freshOnAvatarPage(page, lang);
      let fail = true;
      await page.route("**/api/account/avatar", (route) => {
        if (route.request().method() !== "PUT") return route.fallback();
        if (fail) return route.fulfill({ status: 500, body: "{}" });
        return route.fallback();
      });
      const alert = page
        .getByRole("main")
        .getByRole("alert")
        .filter({ hasText: AVATAR_UI[lang].failed });
      const apply = applyButton(page, lang);

      await pickWithMouse(page, "Apfi");
      await apply.click();
      await expect(alert).toBeVisible();
      await expect(page).toHaveURL(/\/account\/avatar$/);
      await expect(apply).toBeEnabled();

      await page.clock.fastForward(6500);
      await expect(alert, "still there after 6 s").toBeVisible();

      // Applying again fails again: the message is replaced, not gone.
      await apply.click();
      await expect(alert).toBeVisible();

      // Choosing another figure takes it away.
      await pickWithMouse(page, "Broc");
      await expect(alert).toHaveCount(0);

      // A successful retry leaves the page without an error.
      fail = false;
      await apply.click();
      await expect(page).toHaveURL(/\/account$/);
    });
  }
});
