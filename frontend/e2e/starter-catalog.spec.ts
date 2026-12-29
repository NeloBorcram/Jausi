import { expect, test } from "@playwright/test";
import catalogue from "../src/i18n/starter-catalog/de.json" with { type: "json" };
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
  await expect(
    page.getByRole("heading", { name: "Apfel-Zimt-Porridge", level: 1 }),
  ).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveCount(0);
  await page
    .getByRole("button", { name: "In meine Rezepte übernehmen" })
    .click();
  const openCopy = page.getByRole("link", { name: "Mein Rezept öffnen" });
  await expect(openCopy).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveCount(0);
  await openCopy.click();
  await expect(
    page.getByRole("heading", { name: "Apfel-Zimt-Porridge", level: 1 }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Ganzes Rezept bearbeiten" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Apfel-Zimt-Porridge",
  );
  await expect(page.getByText("Haferflocken", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await expect(
    page.getByRole("heading", { name: "Apfel-Zimt-Porridge", level: 1 }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Ganzes Rezept bearbeiten" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Mein Frühstück");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Mein Frühstück", level: 1 }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Ganzes Rezept bearbeiten" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Mein Frühstück",
  );
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await expect(
    page.getByRole("heading", { name: "Mein Frühstück", level: 1 }),
  ).toBeVisible();
  await page.goto("/recipes");
  await expect(
    page.getByRole("link", { name: "Mein Frühstück" }),
  ).toBeVisible();
  await expect(discovery).toBeVisible();
  await page.goto("/recipes/starter/apple-oats");
  await expect(openCopy).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Mein Frühstück", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "In meine Rezepte übernehmen" }),
  ).toHaveCount(0);

  const independent = await browser.newContext();
  try {
    const other = await independent.newPage();
    await register(other, uniqueEmail());
    await other.goto("/recipes");
    await expect(other.getByText("Noch keine Rezepte")).toBeVisible();
    await expect(
      other.getByRole("link", { name: "Mein Frühstück" }),
    ).toHaveCount(0);
    await other.goto("/recipes/starter/apple-oats");
    await expect(
      other.getByRole("heading", { name: "Apfel-Zimt-Porridge", level: 1 }),
    ).toBeVisible();
    await expect(
      other.getByRole("button", { name: "In meine Rezepte übernehmen" }),
    ).toBeVisible();
  } finally {
    await independent.close();
  }
});

test("starter catalogue filters, sorts, announces empty results and resets", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes");
  await page.getByText("Beispielrezepte entdecken", { exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Rezept oder Zutat" });
  const filter = page.getByLabel("Filtern");
  const sort = page.getByLabel("Sortieren");
  const tuna = page.getByRole("link", {
    name: "Zitronen-Couscous mit Thunfisch",
  });
  await expect(tuna).toBeVisible();
  await filter.selectOption("vegan");
  await expect(tuna).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Apfel-Zimt-Porridge" }),
  ).toBeVisible();
  await search.fill("Thunfisch");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Keine passenden Beispielrezepte" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Auswahl zurücksetzen" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(filter).toHaveValue("all");
  await expect(tuna).toBeVisible();
  const cardMetadata = page.locator(".starter-catalog__meta");
  const visibleCount = await cardMetadata.count();
  expect(visibleCount).toBeGreaterThan(1);
  // Derive the expected order from the catalogue, never from the sorter under test
  // or from one fixed recipe duration. Compare every visible card in the batch.
  const sortedMinutes = catalogue.recipes
    .map((recipe) => recipe.minutes)
    .sort((a, b) => a - b)
    .slice(0, visibleCount);
  await sort.selectOption("time");
  await expect(cardMetadata).toHaveText(
    sortedMinutes.map(
      (minutes) => new RegExp(`^\\s*${minutes}\\s+Min\\.\\s+·`),
    ),
  );
  await page.getByRole("button", { name: "Auswahl zurücksetzen" }).click();
  await expect(sort).toHaveValue("curated");
});

test("optional recipe guide is cancelable and only changes browse controls on apply", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes");
  await page.getByText("Beispielrezepte entdecken", { exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Rezept oder Zutat" });
  await search.fill("Apfel");
  const guide = page.getByRole("button", { name: "Hilf mir bei der Auswahl" });
  await guide.click();
  await page
    .getByLabel("Ernährungsweise für diese Suche")
    .selectOption("vegan");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByLabel("Reihenfolge der Vorschläge").selectOption("time");
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(guide).toBeFocused();
  await expect(search).toHaveValue("Apfel");
  await expect(page.getByLabel("Filtern")).toHaveValue("all");
  await guide.click();
  await expect(page.getByLabel("Ernährungsweise für diese Suche")).toHaveValue(
    "all",
  );
  await page
    .getByLabel("Ernährungsweise für diese Suche")
    .selectOption("vegan");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByLabel("Reihenfolge der Vorschläge").selectOption("time");
  await page.getByRole("button", { name: "Vorschläge anzeigen" }).click();
  await expect(guide).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(page.getByLabel("Filtern")).toHaveValue("vegan");
  await expect(page.getByLabel("Sortieren")).toHaveValue("time");
  await expect(page.getByText("Noch keine Rezepte")).toBeVisible();
  await page.reload();
  await page.getByText("Beispielrezepte entdecken", { exact: true }).click();
  await expect(page.getByLabel("Filtern")).toHaveValue("all");
});

test("a larger catalogue reveals bounded batches and a chosen plant-based variant is a separate editable recipe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await register(page, uniqueEmail());
  await page.goto("/recipes");
  const summary = page.getByText("Beispielrezepte entdecken", { exact: true });
  const cards = page.locator(".starter-catalog__card");
  await expect(cards.first()).not.toBeVisible();
  await summary.click();
  await expect(cards).toHaveCount(12);
  await page.getByRole("button", { name: "Mehr Rezepte anzeigen" }).click();
  await expect(cards).toHaveCount(24);
  await expect(cards.nth(12).locator(".starter-catalog__link")).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);

  let creates = 0;
  await page.route("**/api/recipes/starter/spinach-tofu-scramble", (route) => {
    if (route.request().method() === "PUT") creates++;
    return route.continue();
  });
  const original = cards.filter({
    has: page.getByRole("link", { name: "Spinat-Omelett", exact: true }),
  });
  await original
    .getByRole("link", { name: "Vegan: Spinat-Tofu-Pfanne", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Spinat-Tofu-Pfanne", level: 1 }),
  ).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveCount(0);
  expect(creates).toBe(0);
  await page.getByRole("button", { name: "Kopie bearbeiten" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Spinat-Tofu-Pfanne",
  );
  // The quick-add palette also lists unselected ingredients. Assert the actual recipe rows.
  const selectedIngredients = page.locator(".icl-list");
  await expect(
    selectedIngredients.getByText("Tofu", { exact: true }),
  ).toBeVisible();
  await expect(
    selectedIngredients.getByText("Ei", { exact: true }),
  ).toHaveCount(0);
  expect(creates).toBe(1);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Spinat-Tofu-Pfanne", level: 1 }),
  ).toBeVisible();
  expect(creates).toBe(1);
  await page.goto("/recipes/starter/spinach-tofu-scramble");
  await expect(
    page.getByRole("link", { name: "Mein Rezept öffnen" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Mein Rezept bearbeiten" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Spinat-Tofu-Pfanne",
  );
  expect(creates).toBe(1);
  await page.goto("/recipes");
  await expect(
    page.getByRole("link", { name: "Spinat-Tofu-Pfanne", exact: true }),
  ).toHaveCount(1);
});
