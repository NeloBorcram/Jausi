import { expect, test, type Page } from "@playwright/test";
import { starterRecipe } from "../src/recipes/starterCatalog";
import type { Recipe } from "../src/recipes/types";
import type {
  ShoppingFavorite,
  ShoppingItem,
  ShoppingList,
} from "../src/shopping/types";

// Synthetic private account and contract-shaped server data. No hosted account is used.
test.use({ serviceWorkers: "block" });

// The mobile composer is opt-in. The empty-list state may expose it directly.
async function openManualComposer(page: Page) {
  const input = page.locator("#shopping-manual-name");
  const plus = page.getByRole("button", {
    name: /^(?:Etwas hinzufügen|Eintrag hinzufügen|Artikel hinzufügen|Add an item)$/,
  });
  await expect(input.or(plus)).toBeVisible();
  if (!(await input.isVisible())) {
    await plus.click();
  }
  await expect(input).toBeEnabled();
  return input;
}

async function openListManagement(page: Page) {
  await page
    .getByRole("button", { name: /^(?:List options|Listenoptionen)$/ })
    .click();
  await page
    .getByRole("button", { name: /^(?:Manage lists|Listen verwalten)$/ })
    .click();
}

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
  let favorites: ShoppingFavorite[] = [];
  let personal: Recipe | null = null;
  let copyMode = "ASK";
  const flourFavorite: ShoppingFavorite = {
    id: 21,
    ingredientId: 119,
    name: "Mehl",
    category: "PANTRY",
    quantityText: null,
    amount: 750,
    unit: "G",
    packSize: 1000,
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
          case "/api/account/starter-copy-preference":
            return route.fulfill({ json: { mode: copyMode } });
          case "/api/recipes/starter/apple-oats":
            return personal
              ? route.fulfill({ json: personal })
              : route.fulfill({ status: 404, json: {} });
          case "/api/recipes/41":
            return personal
              ? route.fulfill({ json: personal })
              : route.fulfill({ status: 404, json: {} });
          case "/api/recipes":
            return route.fulfill({ json: personal ? [personal] : [] });
          case "/api/ingredients":
          case "/api/pantry":
            return route.fulfill({ json: [] });
          case "/api/shopping-favorites":
            return route.fulfill({ json: favorites });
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
      if (method === "PUT" && path === "/api/account/starter-copy-preference") {
        copyMode = route.request().postDataJSON().mode;
        return route.fulfill({ json: { mode: copyMode } });
      }
      if (method === "PUT" && path === "/api/recipes/starter/apple-oats") {
        const source = starterRecipe("apple-oats", "de")!;
        const body = route.request().postDataJSON();
        expect(body.servings).toBe(source.servings);
        expect(body.name).toBe(source.name);
        personal ??= {
          id: 41,
          name: source.name,
          preparationMinutes: source.minutes,
          servings: source.servings,
          instructions: source.instructions,
          ingredients: source.ingredients,
        };
        return route.fulfill({ json: personal });
      }
      if (
        method === "POST" &&
        path === "/api/shopping-lists/8/items/1/favorite"
      ) {
        favorites = [flourFavorite];
        return route.fulfill({ json: favorites });
      }
      if (method === "DELETE" && path === "/api/shopping-favorites/21") {
        favorites = [];
        return route.fulfill({ json: favorites });
      }
      if (method === "POST" && path === "/api/shopping-lists/8/items") {
        const body = route.request().postDataJSON();
        if (body.items[0].ingredientId === 119) {
          expect(body).toEqual({
            items: [
              {
                ingredientId: 119,
                name: null,
                category: "PANTRY",
                quantityText: null,
                amount: 750,
                unit: "G",
                packSize: 1000,
              },
            ],
          });
          Object.assign(list.items[0]!, {
            amount: 1500,
            missingAmount: 1300,
            packages: 2,
          });
          return route.fulfill({ json: list });
        }
        expect(body).toEqual({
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
  await (await openManualComposer(page)).fill("Waschmittel");
  await page.getByText("Menge und Kategorie (optional)").click();
  await page.locator(".manual-fields select").selectOption("HOUSEHOLD");
  await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "Waschmittel als gekauft markieren" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Artikeleingabe schließen" }).click();
  await page
    .getByRole("checkbox", { name: "Mehl als gekauft markieren" })
    .click();
  const reopen = page.getByRole("checkbox", {
    name: "Kaufmarkierung für Mehl entfernen",
  });
  const bought = page.locator(".compact-aisle > summary").filter({
    hasText: "Gekauft",
  });
  await expect(bought).toBeVisible();
  await bought.click();
  await expect(reopen).toBeVisible();
  await expect(reopen).toBeChecked();
  await reopen.click();
  await expect(
    page.getByRole("checkbox", { name: "Mehl als gekauft markieren" }),
  ).not.toBeChecked();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page
    .getByRole("button", { name: "Mehl als Favorit speichern" })
    .click();
  const addFavorite = page.getByRole("button", {
    name: "Mehl zur Einkaufsliste hinzufügen",
  });
  await expect(addFavorite).toBeVisible();
  await addFavorite.click();
  await expect(page.getByText("2 × Packungen à 1 kg")).toBeVisible();
  await page
    .getByRole("region", { name: "Favoriten" })
    .getByRole("button", { name: "Mehl aus Favoriten entfernen" })
    .click();
  await expect(addFavorite).toHaveCount(0);
  // Cooking is reachable from the bottom navigation without hunting through Recipes.
  const cook = page.getByRole("link", { name: "Kochen", exact: true });
  await expect(cook).toBeVisible();
  await cook.click();
  await expect(page).toHaveURL(/\/cooking$/);
  await expect(cook).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "Kochen", exact: true }),
  ).toBeVisible();
  // The new hub is deliberately not another recipe catalog.
  await expect(page.locator(".starter-catalog__card")).toHaveCount(0);
  await page.getByRole("link", { name: "Rezepte entdecken" }).click();
  await expect(page).toHaveURL(/\/recipes\?cook=1$/);
  const card = page.locator(".starter-catalog__card").filter({
    has: page.getByRole("link", { name: "Apfel-Zimt-Porridge", exact: true }),
  });
  await expect(card.getByRole("button", { name: "Jetzt kochen" })).toHaveCount(
    0,
  );
  await card
    .getByRole("link", { name: "Apfel-Zimt-Porridge", exact: true })
    .click();
  await expect(page).toHaveURL(/\/recipes\/starter\/apple-oats$/);
  await expect(
    page.getByRole("heading", { name: "Apfel-Zimt-Porridge", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Zutaten", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Zubereitung", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Kopie bearbeiten" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "In meine Rezepte übernehmen" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Jetzt kochen" }).click();
  const copyPrompt = page.getByRole("dialog", {
    name: "Dieses Beispiel in deine Rezepte übernehmen?",
  });
  await expect(copyPrompt).toBeVisible();
  await copyPrompt
    .getByRole("button", { name: "Beispielrezepte immer übernehmen" })
    .click();
  await expect(page).toHaveURL(/\/cooking\?resume=1$/);
  expect(copyMode).toBe("ALWAYS");
  expect(personal).not.toBeNull();
  const guided = page.locator(".cooking-mode--hub");
  await expect(
    guided.getByRole("heading", { name: /Schritt 1 von/ }),
  ).toBeVisible();
  const nextStep = guided.getByRole("button", {
    name: "Schritt 2",
    exact: true,
  });
  const position = () =>
    nextStep.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        x: rect.x + window.scrollX,
        y: rect.y + window.scrollY,
        width: rect.width,
        height: rect.height,
      };
    });
  const before = await position();
  await guided.getByRole("button", { name: "Erledigt & weiter" }).click();
  await expect(
    guided.getByRole("heading", { name: /Schritt 2 von/ }),
  ).toBeVisible();
  const after = await position();
  expect(after).toEqual(before); // selection must never shift controls
  await guided.getByRole("button", { name: "Zutaten", exact: true }).click();
  await guided.getByRole("button", { name: "Aktueller Schritt" }).click();
  await expect(
    guided.getByRole("heading", { name: /Schritt 2 von/ }),
  ).toBeVisible();
  await guided.getByRole("button", { name: "Gericht pausieren" }).click();
  await expect(
    page.getByRole("button", { name: "Weiterkochen" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Vorrat", exact: true }).click();
  await expect(page).toHaveURL(/\/pantry$/);
  await page.getByRole("link", { name: "Kochen", exact: true }).click();
  await page.getByRole("button", { name: "Weiterkochen" }).click();
  await expect(
    guided.getByRole("heading", { name: /Schritt 2 von/ }),
  ).toBeVisible();
  await guided.getByRole("button", { name: "Schritt 1 (erledigt)" }).click();
  await guided.getByRole("button", { name: "Schritt wieder öffnen" }).click();
  await expect(
    guided.getByRole("button", { name: "Schritt 1", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("shopping starts on first item, remembers the active list, and stock choices do not move", async ({
  page,
}) => {
  const account = {
    accountId: "42",
    email: "fixture@example.invalid",
    avatar: null,
  };
  const lists: ShoppingList[] = [];
  let nextItem = 1;
  const creates: string[] = [];
  const flour: ShoppingItem = {
    id: 1,
    ingredientId: 119,
    name: "Mehl",
    category: "PANTRY",
    quantityText: null,
    amount: 250,
    unit: "G",
    stockAmount: null,
    packSize: 1000,
    missingAmount: 250,
    packages: 1,
    checked: false,
  };
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      const method = route.request().method();
      if (method === "GET") {
        switch (path) {
          case "/api/session":
            return route.fulfill({ json: account });
          case "/api/auth/features":
            return route.fulfill({
              json: {
                developerPreview: false,
                preferenceWizard: false,
                experienceFlags: {
                  "shopping-list": true,
                  "starter-catalog": true,
                },
              },
            });
          case "/api/auth/permissions":
            return route.fulfill({
              json: { roles: ["USER"], adminConsole: false },
            });
          case "/api/recipes":
            return route.fulfill({
              json: [
                {
                  id: 1,
                  name: "Pfannkuchen",
                  servings: 2,
                  preparationMinutes: 10,
                  instructions: "Verrühren.\nBraten.",
                  ingredients: [
                    { ingredientId: 119, name: "Mehl", quantity: "250 g" },
                    { ingredientId: 71, name: "Ei", quantity: "2 Stück" },
                  ],
                },
              ],
            });
          case "/api/recipes/1":
            return route.fulfill({
              json: {
                id: 1,
                name: "Pfannkuchen",
                servings: 2,
                preparationMinutes: 10,
                instructions: "Verrühren.\nBraten.",
                ingredients: [
                  { ingredientId: 119, name: "Mehl", quantity: "250 g" },
                  { ingredientId: 71, name: "Ei", quantity: "2 Stück" },
                ],
              },
            });
          case "/api/shopping-history":
            return route.fulfill({
              json:
                new URL(route.request().url()).searchParams.get("search") ===
                "T"
                  ? [
                      {
                        ingredientId: null,
                        name: "Toastbrot",
                        category: "BAKERY",
                        uses: 7,
                      },
                    ]
                  : [],
            });
          case "/api/ingredients":
            return route.fulfill({
              json:
                new URL(route.request().url()).searchParams.get("search") ===
                "T"
                  ? [{ id: 1, name: "Tomate" }]
                  : [],
            });
          case "/api/pantry":
          case "/api/shopping-favorites":
            return route.fulfill({ json: [] });
          case "/api/shopping-lists":
            return route.fulfill({
              json: [...lists].reverse().map(({ id, name, items }) => ({
                id,
                name,
                itemCount: items.length,
                checkedCount: 0,
              })),
            });
        }
      }
      if (method === "POST" && path === "/api/shopping-lists") {
        const { name } = route.request().postDataJSON();
        creates.push(name);
        const list = { id: lists.length + 1, name, items: [] };
        lists.push(list);
        return route.fulfill({ status: 201, json: list });
      }
      const match = /^\/api\/shopping-lists\/(\d+)(\/items)?$/.exec(path);
      const list = match && lists.find(({ id }) => id === Number(match[1]));
      if (list) {
        if (method === "GET") return route.fulfill({ json: list });
        if (method === "PUT") {
          list.name = route.request().postDataJSON().name;
          return route.fulfill({ json: list });
        }
        if (method === "POST" && match?.[2]) {
          for (const item of route.request().postDataJSON().items) {
            list.items.push({
              ...flour,
              id: nextItem++,
              ingredientId: item.ingredientId ?? null,
              name: item.name ?? (item.ingredientId === 71 ? "Ei" : "Mehl"),
              category: item.category,
              amount: item.amount ?? null,
              unit: item.unit ?? null,
              missingAmount: item.amount ?? null,
              packSize: item.packSize ?? null,
              packages: item.packSize ? 1 : null,
            });
          }
          return route.fulfill({ json: list });
        }
      }
      return route.fulfill({ status: 404, json: {} });
    },
  );

  await page.goto("/shopping");
  const input = await openManualComposer(page);
  await input.fill("T");
  const suggestions = page.getByRole("listbox").getByRole("option");
  await expect(suggestions.first()).toContainText("Toastbrot");
  await expect(suggestions.nth(1)).toContainText("Tomate");
  await suggestions.first().click();
  await expect(
    page.getByRole("heading", { name: "Einkaufsliste 1" }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Toastbrot als gekauft markieren" }),
  ).toBeVisible();
  await expect(page.locator("#shopping-new-list")).toHaveCount(0);

  await openListManagement(page);
  await page.locator(".list-selection button").click();
  await expect(
    page.getByRole("heading", { name: "Einkaufsliste 2" }),
  ).toBeVisible();
  await expect(input).toBeFocused();
  await openListManagement(page);
  await page.locator("#shopping-list-select").selectOption("1");
  await expect(
    page.getByRole("heading", { name: "Einkaufsliste 1" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Rezepte", exact: true }).click();
  await page.getByRole("link", { name: "Pfannkuchen", exact: true }).click();
  const entry = page.locator(".shopping-entry");
  await expect(
    page.getByText("Zur Einkaufsliste hinzufügen", { exact: true }),
  ).toBeVisible();
  await expect(entry.getByRole("button").first()).toHaveText(/Fehlende/);
  await expect(entry.getByRole("button").last()).toHaveText("Alle Zutaten");
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 740 });
    const buttons = await entry.getByRole("button").all();
    const bounds = await Promise.all(
      buttons.map((button) => button.boundingBox()),
    );
    expect(
      bounds.every(
        (box) =>
          box &&
          box.x >= 0 &&
          box.x + box.width <= width &&
          box.height >= 44 &&
          box.height <= 88,
      ),
    ).toBe(true);
    expect(
      await entry.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
  }
  const recipe = page.getByRole("region", { name: "Einkauf planen" });
  await entry.locator("button").first().click();

  const first = recipe.locator(".shopping-check-options").first();
  await first.scrollIntoViewIfNeeded();
  const buttons = first.getByRole("button");
  const before = await Promise.all(
    await buttons
      .all()
      .then((items) => items.map((button) => button.boundingBox())),
  );
  await buttons.first().click();
  const after = await Promise.all(
    await buttons
      .all()
      .then((items) => items.map((button) => button.boundingBox())),
  );
  expect(after).toEqual(before);
  await expect(buttons.first()).toHaveAttribute("aria-pressed", "true");
  await entry.locator("button").first().click();

  // Immediate transfer reuses list 1 even though list 2 was created more recently.
  await entry.locator("button").last().click();
  await expect(
    recipe.getByRole("status").filter({ hasText: /Einkaufsliste/ }),
  ).toBeVisible();
  expect(creates).toEqual(["Einkaufsliste 1", "Einkaufsliste 2"]);
  expect(lists[0]?.items.map(({ name }) => name)).toEqual([
    "Toastbrot",
    "Mehl",
    "Ei",
  ]);
  expect(lists[1]?.items).toHaveLength(0);
});
