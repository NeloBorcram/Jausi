import { expect, test } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

const initial = {
  enabled: true,
  diet: "VEGETARIAN",
  preferredCookingMinutes: 30,
  preferredServings: 2,
  householdSize: 3,
  cookingSkill: "BEGINNER",
  preferredEffort: "SIMPLE",
  preferredCuisine: "AUSTRIAN",
  preferredBudget: "ECONOMICAL",
  dislikedIngredients: ["OLIVES"],
  availableEquipment: ["OVEN"],
  preferredCategories: ["DINNER"],
};

test("optional cooking preferences prioritise the basics, and saving never resets hidden choices", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await register(page, uniqueEmail());
  let saved: Record<string, unknown> | undefined;
  await page.route("**/api/account/preferences", async (route) => {
    if (route.request().method() === "PUT") {
      saved = route.request().postDataJSON();
      await route.fulfill({ json: { ...initial, ...saved } });
    } else await route.fulfill({ json: initial });
  });
  await page.goto("/account");
  const panel = page.getByRole("region", { name: "Meine Kochvorlieben" });
  await expect(panel).toBeVisible();
  expect(
    await panel.evaluate((el) => {
      const danger = document.querySelector("#delete-title");
      return (
        !!danger &&
        !!(
          el.compareDocumentPosition(danger) & Node.DOCUMENT_POSITION_FOLLOWING
        )
      );
    }),
  ).toBe(true);
  await panel.getByRole("button", { name: "Kochvorlieben bearbeiten" }).click();
  await expect(
    panel.getByLabel("Ernährungsweise", { exact: true }),
  ).toBeVisible();
  await expect(panel.locator("#profile-minutes")).toHaveValue("30");
  await expect(panel.locator("#profile-servings")).toHaveValue("2");
  await expect(panel.locator("#profile-household")).not.toBeVisible();
  const disclosure = panel.getByText("Weitere Kochvorlieben", { exact: true });
  await disclosure.click();
  await expect(panel.locator("#profile-household")).toHaveValue("3");
  await expect(panel.locator("#profile-skill")).toHaveValue("BEGINNER");
  await expect(panel.locator("#profile-availableEquipment-oven")).toBeChecked();
  await disclosure.click();
  await expect(panel.locator("#profile-household")).not.toBeVisible();
  await panel.locator("#profile-diet").selectOption("VEGAN");
  expect(saved).toBeUndefined();
  await panel.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText(
    "Kochvorlieben gespeichert.",
  );
  const originalValues: Partial<typeof initial> = { ...initial };
  delete originalValues.enabled;
  expect(saved).toEqual({ ...originalValues, diet: "VEGAN" });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("disabled cooking preferences stay absent from an ordinary account", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.route("**/api/account/preferences", (route) =>
    route.fulfill({ json: { ...initial, enabled: false } }),
  );
  const response = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/account/preferences") &&
      response.request().method() === "GET",
  );
  await page.goto("/account");
  await response;
  await expect(
    page.getByRole("region", { name: "Meine Kochvorlieben" }),
  ).toHaveCount(0);
});
