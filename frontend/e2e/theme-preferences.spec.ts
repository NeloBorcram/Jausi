import { expect, test } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

test("the header and account share one local theme across layout changes", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/account");
  const shortcut = page.getByRole("banner").getByRole("combobox", {
    name: "Design wechseln",
  });
  const fallback = page.getByLabel("Design", { exact: true });
  await expect(shortcut).toBeVisible();
  await shortcut.selectOption("dark");
  await expect(fallback).toHaveValue("dark");

  await page.setViewportSize({ width: 320, height: 640 });
  await expect(shortcut).toBeHidden();
  await fallback.selectOption("system");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(shortcut).toHaveValue("system");
  const profile = await page.locator(".account-head").boundingBox();
  expect(
    await page.getByRole("region", { name: "Erscheinungsbild" }).boundingBox(),
  ).toMatchObject({
    x: profile!.x,
    width: profile!.width,
  });
});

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
