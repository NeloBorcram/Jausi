import { expect, test } from "@playwright/test";
import { addIngredient, register, uniqueEmail, useUp } from "./helpers";

test("quick pantry picker confirms canonical choices, restores used-up items and cancels without writes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await register(page, uniqueEmail());
  await addIngredient(page, "Ei");
  await addIngredient(page, "Reis");
  await useUp(page, ["Reis"]);
  const plus = page.getByRole("button", { name: "Zutaten schnell auswählen" });
  await plus.click();
  const picker = page.getByRole("dialog", { name: "Zutaten auswählen" });
  await expect(picker).toBeVisible();
  await expect(
    picker.getByRole("heading", { name: "Zutaten auswählen" }),
  ).toBeFocused();
  await expect(
    picker.getByRole("checkbox", { name: "Ei", exact: true }),
  ).toHaveCount(0);
  await picker.getByRole("checkbox", { name: "Reis", exact: true }).check();
  await picker.getByRole("checkbox", { name: "Tomate", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(plus).toBeFocused();
  await expect(
    page.getByRole("checkbox", { name: "Reis", exact: true }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Tomate", exact: true }),
  ).toHaveCount(0);

  await plus.click();
  await picker.getByRole("checkbox", { name: "Reis", exact: true }).check();
  await picker.getByRole("checkbox", { name: "Tomate", exact: true }).check();
  expect(
    await picker.evaluate((el) => el.getBoundingClientRect().width),
  ).toBeLessThanOrEqual(320);
  await picker.getByRole("button", { name: "Auswahl hinzufügen" }).click();
  await expect(picker).toBeHidden();
  await expect(
    page.getByRole("checkbox", { name: "Reis", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Tomate", exact: true }),
  ).toBeChecked();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("partial quick add stops on failure and keeps the remaining selection for retry", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.getByRole("button", { name: "Zutaten schnell auswählen" }).click();
  const picker = page.getByRole("dialog", { name: "Zutaten auswählen" });
  await picker.getByRole("checkbox", { name: "Tomate", exact: true }).check();
  await picker.getByRole("checkbox", { name: "Reis", exact: true }).check();
  await picker.getByRole("checkbox", { name: "Ei", exact: true }).check();
  const attempted: string[] = [];
  await page.route("**/api/pantry/*", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    attempted.push(route.request().url().split("/").at(-1)!);
    if (attempted.length === 2) {
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: "{}",
      });
    }
    await route.continue();
  });
  const confirm = picker.getByRole("button", { name: "Auswahl hinzufügen" });
  const saved = picker.getByRole("checkbox", { name: "Tomate", exact: true });
  const position = await saved.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const group = element
      .closest(".quick-pantry__items")!
      .getBoundingClientRect();
    return {
      x: rect.x - group.x,
      y: rect.y - group.y,
      width: rect.width,
      height: rect.height,
    };
  });
  await confirm.click();
  await expect(picker.getByRole("alert")).toContainText(
    "Speicherung unterbrochen",
  );
  expect(attempted).toEqual(["1", "108"]);
  // Successful entries remain checked and locked in the same grid cell.
  await expect(saved).toBeChecked();
  await expect(saved).toBeDisabled();
  expect(
    await saved.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const group = element
        .closest(".quick-pantry__items")!
        .getBoundingClientRect();
      return {
        x: rect.x - group.x,
        y: rect.y - group.y,
        width: rect.width,
        height: rect.height,
      };
    }),
  ).toEqual(position);
  await expect(
    picker.getByRole("checkbox", { name: "Reis", exact: true }),
  ).toBeChecked();
  await expect(
    picker.getByRole("checkbox", { name: "Ei", exact: true }),
  ).toBeChecked();
  await confirm.click();
  await expect(picker).toBeHidden();
  expect(attempted).toEqual(["1", "108", "108", "71"]);
});
