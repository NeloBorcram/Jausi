import { expect, test } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// Issue #197: a synonym suggests the catalog ingredient under its catalog name.

test("typing a synonym suggests the catalog ingredient and adds it under its catalog name", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  const input = page.getByRole("combobox", { name: "Zutat" });

  await input.fill("Erdä");
  await expect(
    page.getByRole("option", { name: "Erdäpfel", exact: true }),
  ).toBeVisible();

  await input.fill("Kartoff");
  // Süßkartoffel shows that the list answers "Kartoff", not the previous text.
  await expect(
    page.getByRole("option", { name: "Süßkartoffel", exact: true }),
  ).toBeVisible();
  const options = page.getByRole("listbox").getByRole("option");
  // The catalog name leads; the hint says the match came through the synonym.
  await expect(options.first()).toHaveAccessibleName(
    "Erdäpfel, auch Kartoffeln",
  );
  await expect(options.first()).toContainText("Erdäpfel");
  await expect(options.first().locator(".synonym-hint")).toHaveText(
    "· Kartoffeln",
  );
  await expect(page.getByRole("option", { name: /^Erdäpfel/ })).toHaveCount(1);
  await expect(
    page.getByRole("option", { name: "Kartoffeln", exact: true }),
  ).toHaveCount(0);

  await input.fill("Paradeiser");
  await page.getByRole("option", { name: /^Tomate/ }).click();
  await expect(
    page
      .getByRole("group", { name: "Zutaten im Vorrat" })
      .getByRole("listitem"),
  ).toHaveText([/Tomate/]);
});
