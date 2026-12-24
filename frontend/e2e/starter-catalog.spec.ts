import { expect, test } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

test("starter recipes are optional, editable and copied into the current account only", async ({
  page,
  browser,
}) => {
  await register(page, uniqueEmail());
  const discovery = page.getByText("Beispielrezepte entdecken", {
    exact: true,
  });
  await expect(discovery).toBeVisible();
  await page.goto("/recipes");
  await expect(discovery).toBeVisible();
  await expect(page.getByText("Noch keine Rezepte")).toBeVisible();

  const choose = page.getByRole("link", { name: "Apfel-Zimt-Porridge" });
  await expect(choose).not.toBeVisible();
  await discovery.focus();
  await discovery.press("Enter");
  await expect(choose).toBeVisible();
  await choose.click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Apfel-Zimt-Porridge",
  );
  await expect(page.getByText("Haferflocken", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await expect(page.getByText("Noch keine Rezepte")).toBeVisible();

  await discovery.click();
  await choose.click();
  await page.getByLabel("Name", { exact: true }).fill("Mein Frühstück");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Mein Frühstück", level: 1 }),
  ).toBeVisible();
  await page.goto("/recipes");
  await expect(
    page.getByRole("link", { name: "Mein Frühstück" }),
  ).toBeVisible();
  await expect(discovery).toBeVisible();

  const independent = await browser.newContext();
  try {
    const other = await independent.newPage();
    await register(other, uniqueEmail());
    await other.goto("/recipes");
    await expect(other.getByText("Noch keine Rezepte")).toBeVisible();
    await expect(
      other.getByRole("link", { name: "Mein Frühstück" }),
    ).toHaveCount(0);
  } finally {
    await independent.close();
  }
});
