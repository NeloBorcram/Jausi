import { expect, test, type Page } from "@playwright/test";

// Synthetic invitations and identities only. No account or list on a hosted server is modified.
test.use({ serviceWorkers: "block", locale: "en-US" });

const CODE = "a".repeat(43);
const URL = `/join-shopping#${CODE}`;
const SESSION = {
  accountId: "42",
  email: "recipient@example.invalid",
  avatar: null,
};

async function mockHousehold(
  page: Page,
  initial: { signedIn: boolean; shared: boolean },
) {
  let signedIn = initial.signedIn;
  let joined = initial.shared;
  let acceptCount = 0;
  let previewCount = 0;
  await page.addInitScript(() => localStorage.setItem("jausi.locale", "en"));
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const request = route.request();
      const url = new globalThis.URL(request.url());
      const path = url.pathname;
      expect(url.search).not.toContain(CODE);
      if (request.method() === "GET") {
        switch (path) {
          case "/api/shopping-invitations/preview":
            expect(request.headers()["x-jausi-invitation-code"]).toBe(CODE);
            previewCount++;
            return joined
              ? route.fulfill({ status: 404, json: {} })
              : route.fulfill({
                  json: { listName: "Weekend shop", inviterName: "Sam" },
                });
          case "/api/session":
            return signedIn
              ? route.fulfill({ json: SESSION })
              : route.fulfill({
                  status: 401,
                  json: { error: { code: "UNAUTHENTICATED", fields: [] } },
                });
          case "/api/auth/options":
            return route.fulfill({ json: { enabled: false } });
          case "/api/auth/features":
            return route.fulfill({
              json: {
                developerPreview: false,
                preferenceWizard: false,
                experienceFlags: { "shopping-list": true, household: true },
              },
            });
          case "/api/auth/permissions":
            return route.fulfill({
              json: { roles: ["USER"], adminConsole: false },
            });
          case "/api/shopping-lists":
            return route.fulfill({
              json: [
                {
                  id: 1,
                  name: "Private shopping",
                  itemCount: 0,
                  checkedCount: 0,
                  access: "OWNER",
                  archived: false,
                  shared: false,
                },
                ...(joined
                  ? [
                      {
                        id: 2,
                        name: "Weekend shop",
                        itemCount: 1,
                        checkedCount: 1,
                        access: "EDITOR",
                        archived: false,
                        shared: true,
                      },
                    ]
                  : []),
              ],
            });
          case "/api/shopping-lists/1":
            return route.fulfill({
              json: {
                id: 1,
                name: "Private shopping",
                access: "OWNER",
                archived: false,
                shared: false,
                items: [],
              },
            });
          case "/api/shopping-lists/2":
            expect(joined).toBe(true);
            return route.fulfill({
              json: {
                id: 2,
                name: "Weekend shop",
                access: "EDITOR",
                archived: false,
                shared: true,
                items: [
                  {
                    id: 1,
                    ingredientId: null,
                    name: "Milk",
                    category: "DAIRY",
                    quantityText: null,
                    amount: null,
                    unit: null,
                    stockAmount: null,
                    packSize: null,
                    missingAmount: null,
                    packages: null,
                    checked: true,
                    received: false,
                  },
                ],
              },
            });
          case "/api/pantry":
          case "/api/shopping-favorites":
          case "/api/recipes":
          case "/api/ingredients":
          case "/api/shopping-history":
            return route.fulfill({ json: [] });
        }
      }
      if (request.method() === "POST" && path === "/api/session") {
        signedIn = true;
        return route.fulfill({ json: SESSION });
      }
      if (
        request.method() === "POST" &&
        path === "/api/shopping-invitations/accept"
      ) {
        expect(signedIn).toBe(true);
        expect(request.postDataJSON()).toEqual({ code: CODE, viaLink: true });
        acceptCount++;
        joined = true;
        return route.fulfill({ json: { listId: 2 } });
      }
      return route.fulfill({ status: 404, json: {} });
    },
  );
  return { accepts: () => acceptCount, previews: () => previewCount };
}

const joinButton = (page: Page) =>
  page.getByRole("button", { name: /(?:add|join).*(?:shared )?list/i });

async function expectInvitation(page: Page) {
  await expect(page.getByText(/Sam.*Weekend shop/i)).toBeVisible();
}

async function openListManagement(page: Page) {
  const manage = page.getByText(/other lists and invitations|manage lists/i, {
    exact: true,
  });
  if (
    (await manage.isVisible()) &&
    !(await manage.evaluate((element) => element.closest("details")?.open))
  )
    await manage.click();
}

test("signed-in recipient confirms a named invitation once and opens the joined list", async ({
  page,
}) => {
  const mock = await mockHousehold(page, { signedIn: true, shared: false });
  await page.goto(URL);
  await expectInvitation(page);
  await expect(joinButton(page)).toBeEnabled();
  expect(mock.accepts()).toBe(0);
  expect(mock.previews()).toBeGreaterThan(0);
  await joinButton(page).click();
  await expect(page).toHaveURL(/\/shopping(?:\?list=2)?$/);
  await expect(
    page.getByRole("heading", { name: "Weekend shop" }),
  ).toBeVisible();
  expect(mock.accepts()).toBe(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("signed-out recipient sees invitation and both account choices, then confirms after sign-in", async ({
  page,
}) => {
  const mock = await mockHousehold(page, { signedIn: false, shared: false });
  await page.goto(URL);
  await expectInvitation(page);
  const main = page.getByRole("main");
  const login = main
    .getByRole("link", { name: /sign in|log in/i })
    .or(main.getByRole("button", { name: /sign in|log in/i }));
  const register = main
    .getByRole("link", { name: /create.*account|register/i })
    .or(main.getByRole("button", { name: /create.*account|register/i }));
  await expect(login).toBeVisible();
  await expect(register).toBeVisible();
  await expect(joinButton(page)).toHaveCount(0);
  expect(mock.accepts()).toBe(0);
  await login.click();
  // The fragment capability must not be sent to a server or identity provider as a URL query.
  expect(new globalThis.URL(page.url()).search).not.toContain(CODE);
  await page.getByLabel("Email address", { exact: true }).fill(SESSION.email);
  await page.getByLabel("Password", { exact: true }).fill("synthetic-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expectInvitation(page);
  await expect(joinButton(page)).toBeEnabled();
  expect(mock.accepts()).toBe(0);
  await joinButton(page).click();
  await expect(
    page.getByRole("heading", { name: "Weekend shop" }),
  ).toBeVisible();
  expect(mock.accepts()).toBe(1);
});

test("shared-lists section is present only after a list is shared, including when all items are bought", async ({
  page,
}) => {
  await mockHousehold(page, { signedIn: true, shared: false });
  await page.goto("/shopping?list=1");
  await expect(
    page.getByRole("heading", { name: "Private shopping" }),
  ).toBeVisible();
  await openListManagement(page);
  await expect(page.getByText("Shared lists", { exact: true })).toHaveCount(0);
  await page.unrouteAll({ behavior: "wait" });
  await mockHousehold(page, { signedIn: true, shared: true });
  await page.goto("/shopping?list=1");
  await expect(
    page.getByRole("heading", { name: "Private shopping" }),
  ).toBeVisible();
  await openListManagement(page);
  await expect(page.getByText("Shared lists", { exact: true })).toBeVisible();
  await expect(page.getByText("Weekend shop", { exact: true })).toHaveCount(1);
});
