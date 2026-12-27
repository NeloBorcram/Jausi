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

test("quick recipe choices keep their coordinates when chosen and unchosen", async ({
  page,
}) => {
  const fixtures = new Map<string, unknown>([
    [
      "/api/session",
      { accountId: "42", email: "starter@example.org", avatar: null },
    ],
    [
      "/api/auth/features",
      { developerPreview: false, preferenceWizard: false },
    ],
    ["/api/auth/permissions", { roles: ["USER"], adminConsole: false }],
    ["/api/auth/options", { enabled: false, canMigrate: false, linked: false }],
    ["/api/pantry", []],
    ["/api/recipes", []],
    [
      "/api/ingredients",
      [
        { id: 1, name: "Tomate" },
        { id: 71, name: "Ei" },
        { id: 108, name: "Reis" },
        { id: 119, name: "Mehl" },
      ],
    ],
  ]);
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return fixtures.has(path)
      ? route.fulfill({ json: fixtures.get(path) })
      : route.fulfill({ status: 404, json: { error: { code: "NOT_FOUND" } } });
  });
  await page.goto("/recipes/new");
  const picker = page.locator(".quick-recipe");
  const first = picker.getByRole("button", { name: "Tomate", exact: true });
  const second = picker.getByRole("button", { name: "Ei", exact: true });
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await expect(second).toHaveAttribute("aria-pressed", "false");
  const initial = await picker
    .locator(".quick-recipe__choice")
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return { x: x + window.scrollX, y: y + window.scrollY, width, height };
      }),
    );
  expect(initial).toHaveLength(4);
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(first).toBeFocused();
  await expect(second).toHaveAttribute("aria-pressed", "false");
  const chosen = await picker
    .locator(".quick-recipe__choice")
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return { x: x + window.scrollX, y: y + window.scrollY, width, height };
      }),
    );
  expect(chosen).toEqual(initial);
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "false");
  const unchosen = await picker
    .locator(".quick-recipe__choice")
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return { x: x + window.scrollX, y: y + window.scrollY, width, height };
      }),
    );
  expect(unchosen).toEqual(initial);
});
