import { expect, test, type Page } from "@playwright/test";
import {
  accountMenuButton,
  applyButton,
  avatarRadio,
  AVATAR_UI,
  openAvatarPage,
  pickWithMouse,
  previewCircle,
  register,
  uniqueEmail,
} from "./helpers";

// #174 follow-ups from the UX check: no layout jump when the status message goes away, the
// save error stays until the person acts and loses nothing.

async function freshOnAvatarPage(page: Page) {
  await page.clock.install();
  await register(page, uniqueEmail());
  await openAvatarPage(page);
}

/** Top of the heading and of the first card at both widths. */
async function tops(page: Page) {
  const out = [];
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    out.push(
      await page.evaluate(() => ({
        h1: document.querySelector("main h1")!.getBoundingClientRect().y,
        card: document.querySelector(".account-head")!.getBoundingClientRect()
          .y,
      })),
    );
  }
  return out;
}

test("saved: heading and first card keep their place when the status message goes, at 320 and 1280 px", async ({
  page,
}) => {
  await freshOnAvatarPage(page);
  await pickWithMouse(page, "Apfi");
  await applyButton(page).click();
  await expect(page).toHaveURL(/\/account$/);
  const status = page
    .getByRole("status")
    .filter({ hasText: AVATAR_UI.de.saved });
  await expect(status).toBeVisible();
  const before = await tops(page);
  await page.clock.fastForward(10_000);
  await expect(status).toBeHidden();
  expect(await tops(page)).toEqual(before);
});

test("save error: choice and header stay, the message outlasts 6 s and goes on choosing, a retry works", async ({
  page,
}) => {
  await freshOnAvatarPage(page);
  let fail = true;
  await page.route("**/api/account/avatar", (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    if (fail) return route.fulfill({ status: 500, body: "{}" });
    return route.fallback();
  });
  const alert = page
    .getByRole("main")
    .getByRole("alert")
    .filter({ hasText: AVATAR_UI.de.failed });
  const headerPicture = accountMenuButton(page).locator("img");
  const apply = applyButton(page);

  await pickWithMouse(page, "Apfi");
  await apply.click();
  await expect(alert).toHaveText(AVATAR_UI.de.failed);
  await expect(page).toHaveURL(/\/account\/avatar$/);
  await expect(avatarRadio(page, "Apfi")).toBeChecked();
  expect((await previewCircle(page))!.img!.src).toMatch(/apfi/);
  await expect(headerPicture, "header keeps the initial").toHaveCount(0);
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
  await expect(headerPicture).toHaveAttribute("src", /broc/);
});
