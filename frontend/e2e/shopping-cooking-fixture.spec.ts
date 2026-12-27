import { expect, test } from "@playwright/test";
import type { ShoppingItem, ShoppingList } from "../src/shopping/types";

// Synthetic private account and contract-shaped server data. No hosted account is used.
test.use({ serviceWorkers: "block" });

test("phone-sized shopping and cooking: package display, manual non-food item, check and reopen, guided starter recipe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const session = {
    accountId: "42",
    email: "fixture@example.invalid",
    avatar: null,
  };
  const list: ShoppingList = {
    id: 8,
    name: "Wochenende",
    items: [
      {
        id: 1,
        ingredientId: 119,
        name: "Mehl",
        category: "PANTRY",
        quantityText: null,
        amount: 750,
        unit: "G",
        stockAmount: 200,
        packSize: 1000,
        missingAmount: 550,
        packages: 1,
        checked: false,
      },
    ],
  };
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      const method = route.request().method();
      if (method === "GET") {
        switch (path) {
          case "/api/session":
            return route.fulfill({ json: session });
          case "/api/auth/features":
            return route.fulfill({
              json: {
                developerPreview: false,
                preferenceWizard: false,
                experienceFlags: { "shopping-list": true },
              },
            });
          case "/api/auth/permissions":
            return route.fulfill({
              json: { roles: ["USER"], adminConsole: false },
            });
          case "/api/recipes":
          case "/api/ingredients":
          case "/api/pantry":
            return route.fulfill({ json: [] });
          case "/api/shopping-lists":
            return route.fulfill({
              json: [
                {
                  id: list.id,
                  name: list.name,
                  itemCount: list.items.length,
                  checkedCount: list.items.filter((item) => item.checked)
                    .length,
                },
              ],
            });
          case "/api/shopping-lists/8":
            return route.fulfill({ json: list });
        }
      }
      if (method === "POST" && path === "/api/shopping-lists/8/items") {
        expect(route.request().postDataJSON()).toEqual({
          items: [
            { name: "Waschmittel", quantityText: null, category: "HOUSEHOLD" },
          ],
        });
        const item: ShoppingItem = {
          id: 2,
          ingredientId: null,
          name: "Waschmittel",
          category: "HOUSEHOLD",
          quantityText: null,
          amount: null,
          unit: null,
          stockAmount: null,
          packSize: null,
          missingAmount: null,
          packages: null,
          checked: false,
        };
        list.items.push(item);
        return route.fulfill({ json: list });
      }
      if (method === "PATCH" && path === "/api/shopping-lists/8/items/1") {
        list.items[0]!.checked = route.request().postDataJSON().checked;
        return route.fulfill({ json: list });
      }
      return route.fulfill({ status: 404, json: {} });
    },
  );
  await page.goto("/shopping");
  await expect(page.getByRole("heading", { name: "Wochenende" })).toBeVisible();
  await expect(page.getByText("1 × Packung à 1 kg")).toBeVisible();
  await expect(
    page.getByText("Benötigt: 750 g · Zu Hause: 200 g"),
  ).toBeVisible();
  await page.getByLabel("Etwas hinzufügen").fill("Waschmittel");
  await page.getByText("Menge und Kategorie (optional)").click();
  await page.locator(".manual-fields select").selectOption("HOUSEHOLD");
  await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "Waschmittel als gekauft markieren" }),
  ).toBeVisible();
  await page
    .getByRole("checkbox", { name: "Mehl als gekauft markieren" })
    .click();
  const reopen = page.getByRole("checkbox", {
    name: "Kaufmarkierung für Mehl entfernen",
  });
  await expect(reopen).toBeVisible();
  await expect(reopen).toBeChecked();
  await reopen.click();
  await expect(
    page.getByRole("checkbox", { name: "Mehl als gekauft markieren" }),
  ).not.toBeChecked();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  // Cooking is reachable from the bottom navigation without hunting through Recipes.
  const cook = page.getByRole("link", { name: "Kochen", exact: true });
  await expect(cook).toBeVisible();
  await cook.click();
  await expect(page).toHaveURL(/\/cooking$/);
  await expect(cook).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "Kochen", exact: true }),
  ).toBeVisible();
  const card = page.locator(".starter-catalog__card").filter({
    has: page.getByRole("link", { name: "Apfel-Zimt-Porridge", exact: true }),
  });
  await card.getByRole("button", { name: "Jetzt kochen" }).click();
  await expect(
    card.getByRole("heading", { name: /Schritt 1 von/ }),
  ).toBeVisible();
  await card.getByRole("button", { name: "Schritt erledigt" }).click();
  await expect(
    card.getByRole("heading", { name: /Schritt 2 von/ }),
  ).toBeVisible();
  await card.getByRole("button", { name: "Schritt 1 (erledigt)" }).click();
  await card.getByRole("button", { name: "Schritt wieder öffnen" }).click();
  await expect(
    card.getByRole("button", { name: "Schritt 1", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
