import { expect, test } from "@playwright/test";
import type { Recipe } from "../src/recipes/types";
import type { ShoppingList } from "../src/shopping/types";

test.use({ serviceWorkers: "block" });

const recipe: Recipe = {
  id: 8,
  name: "Testpfanne",
  ingredients: [
    { ingredientId: 95, name: "Hühnerfleisch", quantity: "250 g" },
    { ingredientId: 108, name: "Reis", quantity: "140 g" },
  ],
  instructions: "Hühnerfleisch anbraten.\nReis dazu servieren.",
  servings: 2,
  preparationMinutes: 20,
  cooking: {
    stepDetails: [
      {
        stepIndex: 0,
        details: "Fleisch in zwei Portionen braten.",
        beginner: "Zunächst nicht wenden.",
      },
    ],
    variants: [
      {
        kind: "vegan",
        servings: 3,
        preparationMinutes: 25,
        ingredients: [
          { ingredientId: 33, name: "Champignon", quantity: "400 g" },
          { ingredientId: 162, name: "Kichererbsen", quantity: "160 g" },
        ],
        steps: ["Champignon braten.", "Kichererbsen zugeben.", "Servieren."],
        stepDetails: [
          {
            stepIndex: 0,
            details: "In zwei Portionen braten.",
            beginner: "Mit dem Pfannenwender umrühren.",
            readyWhen: "Die Pilze sind gebräunt.",
            commonMistakes: "Nichts anbrennen lassen.",
            durationMinutes: 8,
            heat: "medium-high",
          },
        ],
      },
      {
        kind: "vegetarian",
        ingredients: [
          { ingredientId: 71, name: "Ei", quantity: "3 Stück" },
          { ingredientId: 108, name: "Reis", quantity: "140 g" },
        ],
        steps: ["Ei stocken lassen.", "Servieren."],
        servings: 2,
        preparationMinutes: 12,
      },
    ],
  },
};

for (const layout of ["ACCORDION", "TABS", "GUIDED"] as const) {
  test(`adaptive cooking on mobile: ${layout} uses the authored vegan meal, details and progress`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const shopping: ShoppingList = { id: 1, name: "Testliste", items: [] };
    const submittedIngredients: number[] = [];
    let inventoryWrites = 0;
    await page.route(
      (url) => url.pathname.startsWith("/api/"),
      async (route) => {
        const path = new URL(route.request().url()).pathname;
        const method = route.request().method();
        if (method === "GET") {
          switch (path) {
            case "/api/session":
              return route.fulfill({
                json: {
                  accountId: "42",
                  email: "fixture@example.invalid",
                  avatar: null,
                },
              });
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
            case "/api/cooking-layout":
              return route.fulfill({ json: { layout, revision: 1 } });
            case "/api/recipes":
              return route.fulfill({ json: [recipe] });
            case "/api/recipes/8":
              return route.fulfill({ json: recipe });
            case "/api/pantry":
            case "/api/ingredients":
            case "/api/shopping-favorites":
              return route.fulfill({ json: [] });
            case "/api/shopping-lists":
              return route.fulfill({
                json: [
                  {
                    id: shopping.id,
                    name: shopping.name,
                    itemCount: shopping.items.length,
                    checkedCount: 0,
                  },
                ],
              });
            case "/api/shopping-lists/1":
              return route.fulfill({ json: shopping });
          }
        }
        if (method === "POST" && path === "/api/shopping-lists/1/items") {
          const body = route.request().postDataJSON();
          submittedIngredients.push(
            ...body.items.map(
              (item: { ingredientId: number }) => item.ingredientId,
            ),
          );
          return route.fulfill({ json: shopping });
        }
        if (method !== "GET" && path.startsWith("/api/pantry")) {
          inventoryWrites++;
        }
        return route.fulfill({ status: 404, json: {} });
      },
    );
    await page.goto("/recipes/8");
    const selector = page.getByTestId("recipe-variant");
    await expect(selector).toBeVisible();
    await selector.selectOption("vegan");
    const ingredients = page.getByTestId("ingredients-card");
    await expect(
      ingredients.getByText("Champignon", { exact: true }),
    ).toBeVisible();
    await expect(ingredients.getByText("400 g", { exact: true })).toBeVisible();
    await expect(
      ingredients.getByText("Hühnerfleisch", { exact: true }),
    ).toHaveCount(0);
    // The shopping action receives the same planned variant, not the original recipe.
    const entry = page.locator(".shopping-entry");
    await entry.locator("button").last().click();
    await expect.poll(() => submittedIngredients).toEqual([33, 162]);

    await page.getByRole("button", { name: "Jetzt kochen" }).click();
    await expect(page).toHaveURL(/\/cooking\?resume=1$/);
    const guided = page.locator(
      `.cooking-mode--hub[data-cooking-layout="${layout}"]`,
    );
    const help = guided.locator("[data-cooking-level]");
    await expect(guided).toBeVisible();
    await expect(help).toBeVisible();
    await expect(
      guided.getByRole("heading", { name: "Schritt 1 von 3" }),
    ).toBeVisible();
    await expect(
      guided.getByText("Champignon braten.", { exact: true }),
    ).toBeVisible();
    await expect(
      guided.getByText("Hühnerfleisch anbraten.", { exact: true }),
    ).toHaveCount(0);
    // The compact step is readable first; more detail is deliberately opt-in.
    await expect(
      guided.getByText("In zwei Portionen braten.", { exact: true }),
    ).not.toBeVisible();
    await expect(help).toHaveAttribute("data-cooking-level", "1");
    await help
      .getByRole("button", {
        name: "Details",
        exact: true,
      })
      .click();
    await expect(help).toHaveAttribute("data-cooking-level", "2");
    await expect(
      guided.getByText("In zwei Portionen braten.", { exact: true }),
    ).toBeVisible();
    await help
      .getByRole("button", {
        name: "Anfängerhilfe",
        exact: true,
      })
      .click();
    await expect(help).toHaveAttribute("data-cooking-level", "3");
    await expect(
      guided.getByText("Mit dem Pfannenwender umrühren.", { exact: true }),
    ).toBeVisible();
    await expect(guided.getByText("Die Pilze sind gebräunt.")).toBeVisible();
    await expect(guided.getByText("Nichts anbrennen lassen.")).toBeVisible();

    await guided.getByText("Optionaler Timer", { exact: true }).click();
    await expect(guided.getByLabel("Minuten", { exact: true })).toHaveValue(
      "8",
    );
    await guided.getByRole("button", { name: "Timer starten" }).click();
    await expect(guided.getByRole("timer")).toHaveText(/0[78]:\d\d/);
    await guided.getByRole("button", { name: "Erledigt & weiter" }).click();
    await expect(
      guided.getByRole("heading", { name: "Schritt 2 von 3" }),
    ).toBeVisible();
    await expect(guided.getByRole("timer")).toBeVisible();
    await expect(guided.getByRole("progressbar")).toHaveJSProperty("value", 1);

    await guided.getByRole("button", { name: "Gericht pausieren" }).click();
    await page.getByRole("link", { name: "Vorrat", exact: true }).click();
    await page.getByRole("link", { name: "Kochen", exact: true }).click();
    await page.getByRole("button", { name: "Weiterkochen" }).click();
    await expect(
      guided.getByRole("heading", { name: "Schritt 2 von 3" }),
    ).toBeVisible();
    await expect(
      guided.getByText("Kichererbsen zugeben.", { exact: true }),
    ).toBeVisible();
    await expect(guided.getByRole("timer")).toBeVisible();
    await expect(guided.getByRole("progressbar")).toHaveJSProperty("value", 1);
    expect(inventoryWrites).toBe(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
  });
}
