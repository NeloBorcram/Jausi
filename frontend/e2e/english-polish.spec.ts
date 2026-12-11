import { expect, test } from "@playwright/test";
import { offlinePopover, register, uniqueEmail } from "./helpers";

// UX polish of the English UI (check of PRs #192/#193).

test.describe("English UI", () => {
  // register() is German; the stored choice switches to English afterwards.
  test.beforeEach(async ({ page }) => {
    await register(page, uniqueEmail());
    await page.evaluate(() => localStorage.setItem("jausi.locale", "en"));
  });

  test("the offline date is unambiguous (day, short month, 24 h)", async ({
    page,
    context,
  }) => {
    await page.goto("/pantry");
    await page.evaluate(() => navigator.serviceWorker.ready);
    if (
      await page.evaluate(() => navigator.serviceWorker.controller === null)
    ) {
      await page.reload();
    }
    await expect
      .poll(() =>
        page.evaluate(() => navigator.serviceWorker.controller !== null),
      )
      .toBe(true);
    await context.setOffline(true);
    await page.reload();
    await page
      .getByRole("banner")
      .getByRole("button", { name: /^Offline/ })
      .click();
    await expect(offlinePopover(page)).toContainText(
      /As of \d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}, [0-2]\d:[0-5]\d(?! ?[AP]M)/,
    );
  });
});
