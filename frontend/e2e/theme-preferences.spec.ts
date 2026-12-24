import { expect, test } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

test("appearance is optional, persists on this device and returns to original", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await register(page, uniqueEmail());
  await page.goto("/account");
  const theme = page.getByLabel("Design", { exact: true });
  const html = page.locator("html");
  await expect(theme).toHaveValue("classic");
  await expect(html).not.toHaveAttribute("data-theme", /.+/);
  const original = await page
    .locator("body")
    .evaluate((body) => getComputedStyle(body).backgroundColor);
  for (const choice of ["elegant", "light", "dark", "contrast"]) {
    await theme.selectOption(choice);
    await expect(html).toHaveAttribute("data-theme", choice);
    expect(
      await page
        .locator("body")
        .evaluate((body) => getComputedStyle(body).backgroundColor),
    ).not.toBe(original);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
  }
  await page.reload();
  await expect(theme).toHaveValue("contrast");
  await theme.selectOption("classic");
  await expect(html).not.toHaveAttribute("data-theme", /.+/);
  expect(
    await page
      .locator("body")
      .evaluate((body) => getComputedStyle(body).backgroundColor),
  ).toBe(original);
});
