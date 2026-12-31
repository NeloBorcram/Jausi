import { expect, test } from "@playwright/test";
import { performance } from "node:perf_hooks";

test.use({ serviceWorkers: "block", locale: "de-DE" });

// Same fixture and delay for baseline and candidate. No production data or live network.
test("mobile navigation benchmark with fixed API latency", async ({ page }) => {
  test.setTimeout(60_000);
  const calls: Record<string, number> = {};
  const session = {
    accountId: "42",
    email: "fixture@example.invalid",
    avatar: null,
  };
  const pantry = [{ ingredientId: 119, name: "Mehl", usedUp: false }];
  const recipe = {
    id: 41,
    name: "Test-Pfannkuchen",
    preparationMinutes: 20,
    servings: 2,
    instructions: "Zubereiten",
    ingredients: [{ ingredientId: 119, name: "Mehl", quantity: "100 g" }],
  };
  await page.addInitScript(() => localStorage.setItem("jausi.locale", "de"));
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      calls[path] = (calls[path] ?? 0) + 1;
      await new Promise((resolve) => setTimeout(resolve, 150));
      switch (path) {
        case "/api/session":
          return route.fulfill({ json: session });
        case "/api/auth/features":
          return route.fulfill({
            json: {
              accountId: session.accountId,
              developerPreview: false,
              preferenceWizard: false,
              experienceFlags: { "shopping-list": true, household: false },
            },
          });
        case "/api/auth/permissions":
          return route.fulfill({
            json: { roles: ["USER"], adminConsole: false },
          });
        case "/api/pantry":
          return route.fulfill({ json: pantry });
        case "/api/recipes":
          return route.fulfill({ json: [recipe] });
        case "/api/shopping-lists":
          return route.fulfill({
            json: [
              {
                id: 8,
                name: "Test-Einkauf",
                itemCount: 0,
                checkedCount: 0,
                access: "OWNER",
              },
            ],
          });
        case "/api/shopping-lists/8":
          return route.fulfill({
            json: { id: 8, name: "Test-Einkauf", access: "OWNER", items: [] },
          });
        case "/api/ingredients":
        case "/api/shopping-favorites":
          return route.fulfill({ json: [] });
        default:
          return route.fulfill({ status: 404, json: {} });
      }
    },
  );
  await page.goto("/shopping");
  await expect(
    page.getByRole("heading", { name: "Test-Einkauf" }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  const baseline = { ...calls };
  const timings: Record<string, number[]> = {
    shopping: [],
    recipes: [],
    pantry: [],
  };
  for (let cycle = 0; cycle < 5; cycle++) {
    for (const [label, key, ready] of [
      [
        "Rezepte",
        "recipes",
        page.getByRole("link", { name: "Test-Pfannkuchen", exact: true }),
      ],
      ["Vorrat", "pantry", page.locator(".pantry-row").first()],
      [
        "Einkauf",
        "shopping",
        page.getByRole("heading", { name: "Test-Einkauf" }),
      ],
    ] as const) {
      const started = performance.now();
      await page.getByRole("link", { name: label, exact: true }).click();
      await expect(ready).toBeVisible();
      timings[key].push(Math.round(performance.now() - started));
      await page.waitForLoadState("networkidle");
    }
  }
  const warmCalls = Object.fromEntries(
    Object.entries(calls).map(([key, count]) => [
      key,
      count - (baseline[key] ?? 0),
    ]),
  );
  const median = (values: number[]) =>
    [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const metrics = {
    latencyMs: 150,
    cycles: 5,
    warmCalls,
    medianMs: Object.fromEntries(
      Object.entries(timings).map(([key, values]) => [key, median(values)]),
    ),
    timings,
  };
  console.log("JAUSI_NAVIGATION_METRICS " + JSON.stringify(metrics));
  await test.info().attach("navigation-metrics", {
    body: JSON.stringify(metrics, null, 2),
    contentType: "application/json",
  });
  expect(warmCalls["/api/auth/features"] ?? 0).toBe(0);
  expect(warmCalls["/api/session"] ?? 0).toBe(0);
  expect(warmCalls["/api/recipes"]).toBeLessThanOrEqual(1);
  expect(warmCalls["/api/pantry"]).toBeLessThanOrEqual(1);
  // Shared shopping list access remains live.
  expect(warmCalls["/api/shopping-lists"]).toBe(5);
});
