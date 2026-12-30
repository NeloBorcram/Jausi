import { expect, test, type Page } from "@playwright/test";

// Browser-only consent UI checks with synthetic API responses. No real OAuth client,
// identity, callback, or staged recipe is contacted or created by this fixture.
test.use({ serviceWorkers: "block", locale: "en-US" });
const CONSENT = "/api/v1/recipe-oauth/consent";
const CALLBACK_BASE = "https://assistant.test.invalid/oauth/callback";
const ISSUER = "https://oauth-server.test.invalid";
const STATE = "synthetic-correlation-state";
function callback(approved: boolean): string {
  const url = new URL(CALLBACK_BASE);
  if (approved) url.searchParams.set("code", "synthetic");
  else url.searchParams.set("error", "access_denied");
  url.searchParams.set("state", STATE);
  url.searchParams.set("iss", ISSUER);
  return url.toString();
}
const REQUEST = {
  requestId: "test-request",
  clientId: "fixture-assistant",
  scopes: ["recipes:write"],
};
const SESSION = {
  accountId: "42",
  email: "fixture@example.invalid",
  avatar: null,
};
const allow = (page: Page) =>
  page.getByRole("button", { name: "Allow access", exact: true });
const deny = (page: Page) =>
  page.getByRole("button", { name: "Deny", exact: true });

function deferred() {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => (release = resolve));
  return { waiting, release };
}

async function mockConsent(
  page: Page,
  options: { callback?: string; decisionGate?: Promise<void> } = {},
) {
  const decisions: unknown[] = [];
  let callbacks = 0;
  let loads = 0;
  await page.addInitScript(() => localStorage.setItem("jausi.locale", "en"));
  await page.route("https://assistant.test.invalid/**", async (route) => {
    callbacks++;
    return route.fulfill({
      contentType: "text/plain",
      body: "Fixture callback",
    });
  });
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === CONSENT && request.method() === "POST") {
      const decision = request.postDataJSON() as { approved: boolean };
      decisions.push(decision);
      await options.decisionGate;
      return route.fulfill({
        json: { redirectUri: options.callback ?? callback(decision.approved) },
      });
    }
    if (request.method() === "GET") {
      switch (path) {
        case CONSENT:
          loads++;
          return route.fulfill({ json: REQUEST });
        case "/api/session":
          return route.fulfill({ json: SESSION });
        case "/api/auth/options":
          return route.fulfill({ json: { enabled: false } });
        case "/api/auth/features":
          return route.fulfill({
            json: {
              developerPreview: false,
              preferenceWizard: false,
              recipeIntegration: { "recipe-external": true },
            },
          });
        case "/api/auth/permissions":
          return route.fulfill({
            json: { roles: ["USER"], adminConsole: false },
          });
        case "/api/recipes":
        case "/api/pantry":
        case "/api/ingredients":
        case "/api/shopping-lists":
          return route.fulfill({ json: [] });
      }
    }
    return route.fulfill({ status: 404, json: {} });
  });
  return { decisions, callbacks: () => callbacks, loads: () => loads };
}

for (const approved of [true, false]) {
  test(`explicit decision ${approved ? "allows" : "denies"} the displayed client only once`, async ({
    page,
  }) => {
    const scope = await mockConsent(page);
    await page.goto("/recipes/oauth-consent");
    await expect(
      page.getByRole("heading", { name: "Authorize recipe access?" }),
    ).toBeVisible();
    await expect(
      page.getByText(REQUEST.clientId, { exact: true }),
    ).toBeVisible();
    await expect(allow(page)).toBeEnabled();
    await expect(deny(page)).toBeEnabled();
    expect(scope.loads()).toBe(1);
    expect(scope.decisions).toEqual([]);
    expect(scope.callbacks()).toBe(0);
    await (approved ? allow(page) : deny(page)).click();
    await expect(page).toHaveURL(callback(approved));
    expect(scope.decisions).toEqual([
      { requestId: REQUEST.requestId, approved },
    ]);
    expect(scope.callbacks()).toBe(1);
  });
}

for (const malformed of [
  "javascript:alert(1)",
  CALLBACK_BASE + "?code=synthetic",
  callback(false),
  callback(true) + "&code=duplicate",
]) {
  test(`unsafe or inconsistent callback is refused: ${malformed}`, async ({
    page,
  }) => {
    const scope = await mockConsent(page, { callback: malformed });
    await page.goto("/recipes/oauth-consent");
    await allow(page).click();
    await expect(
      page.getByText(/The request could not be completed/),
    ).toBeVisible();
    expect(scope.callbacks()).toBe(0);
    expect(scope.decisions).toEqual([
      { requestId: REQUEST.requestId, approved: true },
    ]);
    await expect(allow(page)).toHaveCount(0);
    await expect(deny(page)).toHaveCount(0);
  });
}

test("page leaving during a delayed decision suppresses the late callback", async ({
  page,
}) => {
  const gate = deferred();
  const scope = await mockConsent(page, { decisionGate: gate.waiting });
  await page.goto("/recipes/oauth-consent");
  await allow(page).click();
  await expect(allow(page)).toBeDisabled();
  await expect(deny(page)).toBeDisabled();
  await expect.poll(() => scope.decisions.length).toBe(1);
  // pagehide also guards pages restored from browser back/forward cache.
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const late = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === CONSENT &&
      response.request().method() === "POST",
  );
  gate.release();
  await late;
  await expect(page.getByText(/This request is unavailable/)).toBeVisible();
  expect(scope.callbacks()).toBe(0);
  expect(scope.decisions).toEqual([
    { requestId: REQUEST.requestId, approved: true },
  ]);
  await expect(allow(page)).toHaveCount(0);
});

test("offline invalidates visible consent instead of automatically submitting or restoring it", async ({
  page,
}) => {
  const scope = await mockConsent(page);
  await page.goto("/recipes/oauth-consent");
  await expect(allow(page)).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(
    page.getByText(/Offline – the request cannot be approved/),
  ).toBeVisible();
  await expect(allow(page)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(allow(page)).toHaveCount(0);
  expect(scope.callbacks()).toBe(0);
  expect(scope.decisions).toEqual([]);
});
