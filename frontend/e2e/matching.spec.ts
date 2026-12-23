import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail, createRecipe } from "./helpers";
import de from "../src/i18n/locales/de.json" with { type: "json" };

const NO_FULL_MATCH = de.matching.noFullMatch;

async function fillPantry(page: Page, ingredients: string[]): Promise<void> {
  for (const ingredient of ingredients) await addIngredient(page, ingredient);
  await expect(
    page
      .getByRole("group", { name: "Zutaten im Vorrat" })
      .getByRole("listitem"),
  ).toHaveCount(ingredients.length);
}

test("US-08 AK 1: the two-option filter with counts shows only fully matching recipes", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await fillPantry(page, ["Reis", "Tomate"]);
  await createRecipe(page, "Tomatenreis", ["Reis", "Tomate"]);
  await createRecipe(page, "Eierreis", ["Reis", "Ei"]);

  await page.goto("/recipes");
  await expect(page.getByRole("link", { name: "Tomatenreis" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Eierreis" })).toBeVisible();

  const all = page.getByRole("button", { name: "Alle 2" });
  const fully = page.getByRole("button", { name: "Alles da 1" });
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(fully).toHaveAttribute("aria-pressed", "false");
  for (const toggle of [all, fully])
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await fully.click();
  await expect(fully).toHaveAttribute("aria-pressed", "true");
  await expect(all).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("link", { name: "Tomatenreis" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Eierreis" })).toHaveCount(0);

  await all.click();
  await expect(page.getByRole("link", { name: "Tomatenreis" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Eierreis" })).toBeVisible();
});

test("US-08 AK 3: no fully matching recipe shows a hint and 'Filter aufheben'", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await fillPantry(page, ["Reis"]);
  await createRecipe(page, "Eierreis", ["Reis", "Ei"]);

  await page.goto("/recipes");
  await expect(page.getByRole("link", { name: "Eierreis" })).toBeVisible();
  await page.getByRole("button", { name: "Alles da 0" }).click();
  await expect(page.getByText(NO_FULL_MATCH)).toBeVisible();
  await expect(page.getByRole("link", { name: "Eierreis" })).toHaveCount(0);

  await page.getByRole("button", { name: "Filter aufheben" }).click();
  await expect(page.getByRole("link", { name: "Eierreis" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Alle 1" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("#184: the recipe page loads the recipe once and still shows the matching", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await fillPantry(page, ["Reis"]);
  await createRecipe(page, "Eierreis", ["Reis", "Ei"]);

  const loads: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === "GET" && /^\/api\/recipes\/\d+$/.test(pathname))
      loads.push(pathname);
  });
  await page.goto("/recipes");
  await page.getByRole("link", { name: "Eierreis" }).click();

  await expect(page.getByRole("heading", { name: "Eierreis" })).toBeVisible();
  await expect(page.getByText("1 Zutat fehlt")).toBeVisible();
  expect(loads).toHaveLength(1);
});
