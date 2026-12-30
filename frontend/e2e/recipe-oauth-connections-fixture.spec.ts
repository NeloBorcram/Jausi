import { expect, test, type Page } from "@playwright/test";

// Browser-only checks. All account and persistent OAuth connection data is synthetic;
// no authentic OAuth token, server or callback is used.
test.use({ serviceWorkers: "block", locale: "en-US" });
const ENDPOINT = "/api/v1/recipe-oauth/connections";
const PAGE_PATH = "/recipes/integration";
const FIRST = {
  id: "00000000-0000-4000-8000-000000000001",
  clientId: "fixture-assistant-one",
  scopes: ["recipes:read", "recipes:write", "offline_access"],
  expiresAt: "2027-01-07T12:00:00Z",
  lastUsedAt: "2026-12-30T12:00:00Z",
};
const SECOND = {
  ...FIRST,
  id: "00000000-0000-4000-8000-000000000002",
  clientId: "fixture-assistant-two",
  scopes: ["ingredients:read", "offline_access"],
};
const SESSION = {
  accountId: "42",
  email: "fixture@example.invalid",
  avatar: null,
};
const heading = (page: Page) =>
  page.getByRole("heading", { name: "Connected applications", exact: true });
const row = (page: Page, client: string) =>
  page.getByRole("listitem").filter({ hasText: client });
const disconnect = (page: Page, client: string) =>
  row(page, client).getByRole("button", { name: "Disconnect", exact: true });

function deferred() {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => (release = resolve));
  return { waiting, release };
}

async function mockConnections(
  page: Page,
  options: {
    getStatus?: number;
    deleteStatus?: number;
    deleteGate?: Promise<void>;
    firstListGate?: Promise<void>;
  } = {},
) {
  let rows = [FIRST, SECOND];
  let loads = 0;
  const revocations: string[] = [];
  await page.addInitScript(() => localStorage.setItem("jausi.locale", "en"));
  await page.route("**/api/**", async (route) => {
    const method = route.request().method();
    const path = new URL(route.request().url()).pathname;
    if (method === "GET" && path === ENDPOINT) {
      loads++;
      const snapshot = rows;
      if (loads === 1) await options.firstListGate;
      if (options.getStatus)
        return route.fulfill({ status: options.getStatus, json: {} });
      return route.fulfill({ json: snapshot });
    }
    if (method === "DELETE" && path.startsWith(ENDPOINT + "/")) {
      const id = path.slice(ENDPOINT.length + 1);
      revocations.push(id);
      await options.deleteGate;
      if (options.deleteStatus)
        return route.fulfill({ status: options.deleteStatus, json: {} });
      rows = rows.filter((entry) => entry.id !== id);
      return route.fulfill({ status: 204 });
    }
    if (method === "GET") {
      switch (path) {
        case "/api/session":
          return route.fulfill({ json: SESSION });
        case "/api/auth/options":
          return route.fulfill({ json: { enabled: false } });
        case "/api/auth/features":
          // Revocation is available even after recipe-write eligibility was removed.
          return route.fulfill({
            json: {
              developerPreview: false,
              preferenceWizard: false,
              recipeIntegration: {},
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
  return {
    loads: () => loads,
    revocations,
    clear: () => (rows = []),
  };
}

test("lists persistent connections and revokes only the explicitly selected one", async ({
  page,
}) => {
  const mock = await mockConnections(page);
  await page.goto(PAGE_PATH);
  await expect(heading(page)).toBeVisible();
  await expect(row(page, FIRST.clientId)).toBeVisible();
  await expect(row(page, SECOND.clientId)).toBeVisible();
  await expect(row(page, FIRST.clientId)).toContainText("Read my recipes");
  await expect(row(page, FIRST.clientId)).toContainText("Import my recipes");
  await expect(row(page, FIRST.clientId)).toContainText(
    /Access after browser sign-out/,
  );
  expect(mock.revocations).toEqual([]);

  await disconnect(page, FIRST.clientId).click();
  await expect(row(page, FIRST.clientId)).toHaveCount(0);
  await expect(row(page, SECOND.clientId)).toBeVisible();
  expect(mock.revocations).toEqual([FIRST.id]);
  await disconnect(page, SECOND.clientId).click();
  await expect(page.getByText("No connected applications.")).toBeVisible();
  expect(mock.revocations).toEqual([FIRST.id, SECOND.id]);
  await page.reload();
  await expect(page.getByText("No connected applications.")).toBeVisible();
  await expect(row(page, FIRST.clientId)).toHaveCount(0);
});

for (const status of [403, 404]) {
  test(`revoke failure (${status}) is visible and does not claim success`, async ({
    page,
  }) => {
    const mock = await mockConnections(page, { deleteStatus: status });
    await page.goto(PAGE_PATH);
    await disconnect(page, FIRST.clientId).click();
    const section = heading(page).locator("..");
    await expect(section.getByRole("alert")).toBeVisible();
    await expect(row(page, FIRST.clientId)).toBeVisible();
    await expect(row(page, SECOND.clientId)).toBeVisible();
    await expect(disconnect(page, FIRST.clientId)).toBeEnabled();
    expect(mock.revocations).toEqual([FIRST.id]);
  });

  test(`unavailable connection list (${status}) exposes no controls`, async ({
    page,
  }) => {
    const mock = await mockConnections(page, { getStatus: status });
    await page.goto(PAGE_PATH);
    await expect.poll(mock.loads).toBeGreaterThan(0);
    await expect(heading(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Disconnect" })).toHaveCount(
      0,
    );
    expect(mock.revocations).toEqual([]);
  });
}

test("while revoking only one deliberate request runs", async ({ page }) => {
  const gate = deferred();
  const mock = await mockConnections(page, { deleteGate: gate.waiting });
  await page.goto(PAGE_PATH);
  await disconnect(page, FIRST.clientId).click();
  await expect(disconnect(page, FIRST.clientId)).toBeDisabled();
  await expect(disconnect(page, SECOND.clientId)).toBeDisabled();
  await expect.poll(() => mock.revocations.length).toBe(1);
  gate.release();
  await expect(row(page, FIRST.clientId)).toHaveCount(0);
  await expect(disconnect(page, SECOND.clientId)).toBeEnabled();
  expect(mock.revocations).toEqual([FIRST.id]);
});

test("offline clears the visible list and never restores stale connections", async ({
  page,
}) => {
  const mock = await mockConnections(page);
  await page.goto(PAGE_PATH);
  await expect(row(page, FIRST.clientId)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(row(page, FIRST.clientId)).toHaveCount(0);
  await expect(heading(page)).toHaveCount(0);
  mock.clear();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("No connected applications.")).toBeVisible();
  await expect(row(page, FIRST.clientId)).toHaveCount(0);
  expect(mock.revocations).toEqual([]);
});

test("late list response after going offline never reveals the old account snapshot", async ({
  page,
}) => {
  const gate = deferred();
  const mock = await mockConnections(page, { firstListGate: gate.waiting });
  await page.goto(PAGE_PATH);
  await expect.poll(mock.loads).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  mock.clear();
  const oldResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === ENDPOINT &&
      response.request().method() === "GET",
  );
  gate.release();
  await oldResponse;
  await expect(row(page, FIRST.clientId)).toHaveCount(0);
  await expect(heading(page)).toHaveCount(0);

  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("No connected applications.")).toBeVisible();
  await expect(row(page, FIRST.clientId)).toHaveCount(0);
  expect(mock.revocations).toEqual([]);
});
