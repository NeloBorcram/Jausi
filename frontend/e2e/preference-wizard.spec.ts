import { expect, test, type Page } from "@playwright/test";

// Synthetic server fixtures: the wizard remains disabled by default on the real server.
// Mock only this test's API traffic; no real user, flag or preference is changed.
test.use({ serviceWorkers: "block" });

const emptyPreferences = {
  enabled: true,
  diet: null,
  preferredCookingMinutes: null,
  preferredServings: null,
  cookingSkill: null,
  preferredEffort: null,
  preferredCuisine: null,
  preferredBudget: null,
  householdSize: null,
  dislikedIngredients: null,
  availableEquipment: null,
  preferredCategories: null,
};

async function mockAccount(
  page: Page,
  id: string,
  exposed = true,
  rangeEnabled = false,
) {
  let session = {
    accountId: id,
    email: `wizard-${id}@example.org`,
    avatar: null,
  };
  const initial = {
    ...emptyPreferences,
    ...(rangeEnabled
      ? { preferredCookingMinutesMin: null, preferredCookingMinutesMax: null }
      : {}),
  };
  let preferences: Record<string, unknown> = { ...initial };
  const writes: unknown[] = [];
  let preferenceReads = 0;
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const method = route.request().method();
    if (method === "GET") {
      switch (pathname) {
        case "/api/session":
          return route.fulfill({ json: session });
        case "/api/auth/features":
          return route.fulfill({
            json: { developerPreview: false, preferenceWizard: exposed },
          });
        case "/api/auth/permissions":
          return route.fulfill({
            json: { roles: ["USER"], adminConsole: false },
          });
        case "/api/pantry":
        case "/api/recipes":
        case "/api/ingredients":
          return route.fulfill({ json: [] });
        case "/api/account/preferences":
          preferenceReads++;
          return route.fulfill({ json: preferences });
      }
    }
    if (method === "PUT" && pathname === "/api/account/preferences") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      writes.push(body);
      preferences = { ...preferences, ...body };
      return route.fulfill({ json: preferences });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  return {
    writes,
    preferenceReads: () => preferenceReads,
    switchSession: (nextId: string) => {
      session = {
        accountId: nextId,
        email: `wizard-${nextId}@example.org`,
        avatar: null,
      };
      preferences = { ...initial };
    },
  };
}

const wizard = (page: Page) =>
  page.getByRole("region", { name: "Deine Kochvorlieben" });
const start = (page: Page) =>
  wizard(page).getByRole("button", { name: "Kochvorlieben festlegen" });
const diet = (page: Page) =>
  wizard(page).getByLabel("Ernährungsweise", { exact: true });

test("optional invitation: changing a draft then skipping does not save and does not nag again in the same tab", async ({
  page,
}) => {
  const account = await mockAccount(page, "42");
  await page.goto("/pantry");
  await expect(wizard(page)).toBeVisible();
  await start(page).click();
  await expect(diet(page)).toBeFocused();
  await diet(page).selectOption("VEGAN");
  expect(account.writes).toEqual([]);

  await wizard(page).getByRole("button", { name: "Jetzt nicht" }).click();
  await expect(wizard(page)).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Zutat" })).toBeFocused();
  expect(account.writes).toEqual([]);

  const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
  await nav.getByRole("link", { name: "Rezepte", exact: true }).click();
  await expect(page).toHaveURL(/\/recipes$/);
  await nav.getByRole("link", { name: "Vorrat", exact: true }).click();
  await expect(page).toHaveURL(/\/pantry$/);
  await expect(wizard(page)).toHaveCount(0);
  expect(account.writes).toEqual([]);
});

test("explicit vegan save is sent once; a separate account starts with its own preferences", async ({
  page,
  browser,
  baseURL,
}) => {
  const account = await mockAccount(page, "42");
  await page.goto("/pantry");
  await start(page).click();
  await expect(diet(page).locator("option:checked")).toHaveText("Keine Angabe");
  await diet(page).selectOption("VEGAN");
  expect(account.writes).toEqual([]);
  await wizard(page).getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText("Kochvorlieben gespeichert.", { exact: true }),
  ).toBeVisible();
  expect(account.writes).toEqual([
    {
      diet: "VEGAN",
      preferredCookingMinutes: null,
      preferredServings: null,
    },
  ]);
  await expect(wizard(page)).toHaveCount(0);

  const otherContext = await browser.newContext({
    baseURL,
    locale: "de-DE",
    serviceWorkers: "block",
  });
  try {
    const other = await otherContext.newPage();
    const otherAccount = await mockAccount(other, "43");
    await other.goto("/pantry");
    await start(other).click();
    await expect(diet(other).locator("option:checked")).toHaveText(
      "Keine Angabe",
    );
    expect(otherAccount.writes).toEqual([]);
  } finally {
    await otherContext.close();
  }
});

test("a session replaced while the wizard is open receives no stale draft", async ({
  page,
}) => {
  const account = await mockAccount(page, "42");
  await page.goto("/pantry");
  await start(page).click();
  await diet(page).selectOption("VEGAN");
  account.switchSession("43");
  await wizard(page).getByRole("button", { name: "Speichern" }).click();
  await expect(wizard(page)).toHaveCount(0);
  expect(account.writes).toEqual([]);
});

test("a false server exposure hint does not request or show profile setup", async ({
  page,
}) => {
  const account = await mockAccount(page, "42", false);
  const hinted = page.waitForResponse("**/api/auth/features");
  await page.goto("/pantry");
  await hinted;
  await expect(
    page.getByRole("heading", { name: "Vorrat", exact: true }),
  ).toBeVisible();
  await expect(wizard(page)).toHaveCount(0);
  expect(account.preferenceReads()).toBe(0);
  expect(account.writes).toEqual([]);
});

test("mobile cooking time slider is optional and saves an accessible bounded range", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const account = await mockAccount(page, "42", true, true);
  await page.goto("/pantry");
  await start(page).click();
  const minimum = wizard(page).getByRole("slider", { name: /Kürzeste Dauer/ });
  const maximum = wizard(page).getByRole("slider", { name: /Längste Dauer/ });
  await expect(minimum).toBeDisabled();
  await expect(maximum).toBeDisabled();
  await expect(
    wizard(page).getByText("Keine Zeitpräferenz", { exact: true }),
  ).toBeVisible();
  await wizard(page).getByLabel("Bevorzugte Zeitspanne festlegen").check();
  await expect(minimum).toHaveValue("15");
  await expect(maximum).toHaveValue("45");
  await minimum.press("ArrowRight");
  await expect(minimum).toHaveValue("16");
  await maximum.press("ArrowRight");
  await expect(maximum).toHaveValue("46");
  await expect(
    wizard(page).getByText("16–46 Min.", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await wizard(page).getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText("Kochvorlieben gespeichert.", { exact: true }),
  ).toBeVisible();
  expect(account.writes).toEqual([
    {
      diet: null,
      preferredCookingMinutes: 46,
      preferredCookingMinutesMin: 16,
      preferredCookingMinutesMax: 46,
      preferredServings: null,
    },
  ]);
});
