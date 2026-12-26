import { expect, test } from "@playwright/test";
import type { paths } from "../src/api/schema";
import catalogue from "../src/i18n/starter-catalog/de.json" with { type: "json" };

type FixturePath =
  | "/session"
  | "/auth/features"
  | "/auth/permissions"
  | "/auth/options"
  | "/recipes"
  | "/pantry"
  | "/ingredients";
type ResponseData<P extends FixturePath> =
  paths[P]["get"]["responses"][200]["content"]["application/json"];

// Contract-shaped test fixtures for a new ordinary account. No real login, database,
// or feature changes here: the packaged release smoke tests those boundaries.
test.use({ serviceWorkers: "block" });

test("a new account can browse and sort the current starter catalogue", async ({
  page,
}) => {
  const account: ResponseData<"/session"> = {
    accountId: "42",
    email: "starter@example.org",
    avatar: null,
  };
  const features: ResponseData<"/auth/features"> = {
    developerPreview: false,
    preferenceWizard: false,
  };
  const permissions: ResponseData<"/auth/permissions"> = {
    roles: ["USER"],
    adminConsole: false,
  };
  const options: ResponseData<"/auth/options"> = {
    enabled: false,
    canMigrate: false,
    linked: false,
  };
  const archive: ResponseData<"/recipes"> = [];
  const pantry: ResponseData<"/pantry"> = [];
  const ingredients: ResponseData<"/ingredients"> = [];
  const fixtures = new Map<string, unknown>([
    ["/api/session", account],
    ["/api/auth/features", features],
    ["/api/auth/permissions", permissions],
    ["/api/auth/options", options],
    ["/api/recipes", archive],
    ["/api/pantry", pantry],
    ["/api/ingredients", ingredients],
  ]);
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === "GET" && fixtures.has(path))
      return route.fulfill({ json: fixtures.get(path) });
    return route.fulfill({
      status: 404,
      json: { error: { code: "NOT_FOUND" } },
    });
  });

  await page.goto("/recipes");
  await expect(page.getByText("Noch keine Rezepte")).toBeVisible();
  await page.getByText("Beispielrezepte entdecken", { exact: true }).click();
  const durations = page.locator(".starter-catalog__meta");
  await expect(durations.first()).toBeVisible();
  const count = await durations.count();
  expect(count).toBeGreaterThan(1);

  await page.getByLabel("Sortieren").selectOption("time");
  const expected = catalogue.recipes
    .map(({ minutes }) => minutes)
    .sort((a, b) => a - b)
    .slice(0, count);
  await expect(durations).toHaveText(
    expected.map((minutes) => new RegExp(`^\\s*${minutes}\\s+Min\\.`)),
  );
});
