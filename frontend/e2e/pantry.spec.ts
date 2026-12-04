import { expect, test } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

test("register, fill the pantry and find it sorted after reload (US-01, US-02)", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await expect(page.getByText("Noch keine Zutaten im Vorrat")).toBeVisible();

  await addIngredient(page, "Tomate");
  await addIngredient(page, "Reis");
  const pantry = page.getByRole("group", { name: "Zutaten im Vorrat" });
  await expect(pantry.getByRole("listitem")).toHaveText([/Reis/, /Tomate/]);

  await page.reload();
  await expect(pantry.getByRole("listitem")).toHaveText([/Reis/, /Tomate/]);
});
