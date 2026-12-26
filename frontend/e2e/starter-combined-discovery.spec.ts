import { expect, test } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

test("starter catalogue combines dietary and practical choices on a small screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await register(page, uniqueEmail());
  await page.goto("/recipes");
  await page.getByText("Beispielrezepte entdecken", { exact: true }).click();

  const search = page.getByRole("searchbox", { name: "Rezept oder Zutat" });
  const diet = page.getByLabel("Filtern");
  const quickOnly = page.getByRole("checkbox", { name: "Bis 20 Minuten" });
  const fewOnly = page.getByRole("checkbox", { name: "Maximal 6 Zutaten" });

  await search.fill("Kichererbsen, Zitrone");
  await expect(
    page.getByRole("link", { name: "Zitronen-Couscous mit Kichererbsen" }),
  ).toBeVisible();

  await search.clear();
  await diet.selectOption("vegan");
  await quickOnly.check();
  await fewOnly.check();
  await expect(
    page.getByRole("link", { name: "Apfel-Zimt-Porridge" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Rote-Linsen-Suppe" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Zitronen-Couscous mit Kichererbsen" }),
  ).toHaveCount(0);
  await expect(diet).toHaveValue("vegan");
  await expect(quickOnly).toBeChecked();
  await expect(fewOnly).toBeChecked();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);

  await page.getByRole("button", { name: "Auswahl zurücksetzen" }).click();
  await expect(search).toBeFocused();
  await expect(diet).toHaveValue("all");
  await expect(quickOnly).not.toBeChecked();
  await expect(fewOnly).not.toBeChecked();
  await expect(
    page.getByRole("link", { name: "Rote-Linsen-Suppe" }),
  ).toBeVisible();
});
