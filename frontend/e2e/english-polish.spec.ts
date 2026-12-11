import { expect, test, type Page } from "@playwright/test";
import { offlinePopover, register, uniqueEmail } from "./helpers";

// UX polish of the English UI (check of PRs #192/#193).

function option(page: Page, name: "Deutsch" | "English") {
  return page.getByRole("button", { name, exact: true });
}

async function widths(page: Page): Promise<[number, number]> {
  const de = (await option(page, "Deutsch").boundingBox())!.width;
  const en = (await option(page, "English").boundingBox())!.width;
  return [de, en];
}

for (const width of [320, 1280]) {
  test(`switch buttons are equally wide and do not jump at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/login");
    const before = await widths(page);
    expect(Math.abs(before[0] - before[1]), "Deutsch vs. English").toBeLessThan(
      1,
    );

    await option(page, "English").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    const after = await widths(page);
    expect(Math.abs(after[0] - after[1]), "after switching").toBeLessThan(1);
    expect(Math.abs(after[0] - before[0]), "Deutsch before/after").toBeLessThan(
      1,
    );
    expect(Math.abs(after[1] - before[1]), "English before/after").toBeLessThan(
      1,
    );

    await option(page, "Deutsch").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
    const back = await widths(page);
    expect(Math.abs(back[0] - before[0]), "Deutsch back").toBeLessThan(1);
    expect(Math.abs(back[1] - before[1]), "English back").toBeLessThan(1);
  });
}

test.describe("English UI", () => {
  // register() is German; the stored choice switches to English afterwards.
  test.beforeEach(async ({ page }) => {
    await register(page, uniqueEmail());
    await page.evaluate(() => localStorage.setItem("jausi.locale", "en"));
  });

  test("the recipe archive is called Recipes in nav, heading and title", async ({
    page,
  }) => {
    await page.goto("/recipes");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.getByRole("heading", { level: 1, name: "Recipes", exact: true }),
    ).toBeVisible();
    await expect(page).toHaveTitle(/^Recipes\b/);
    await expect(page).not.toHaveTitle(/archive/i);
    await expect(
      page
        .getByRole("navigation")
        .getByRole("link", { name: "Recipes" })
        .first(),
    ).toBeVisible();
    await expect(page.getByText(/Recipe archive/)).toHaveCount(0);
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
