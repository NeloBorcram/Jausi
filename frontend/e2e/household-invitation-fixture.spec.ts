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

const listOptions = (page: Page) =>
  page.getByRole("button", { name: "List options", exact: true });

async function openListManagement(page: Page) {
  await listOptions(page).click();
  const dialog = page.getByRole("dialog", {
    name: "List options",
    exact: true,
  });
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Manage lists", exact: true })
    .click();
}

async function closeListOptions(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(listOptions(page)).toBeFocused();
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

test("mobile shopping puts groceries first, promotes Finish only when done, and keeps quick Add within reach", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => localStorage.setItem("jausi.locale", "en"));
  const item = (id: number, name: string, checked: boolean) => ({
    id,
    name,
    ingredientId: null,
    category: "PANTRY",
    quantityText: null,
    amount: null,
    unit: null,
    stockAmount: null,
    packSize: null,
    missingAmount: null,
    packages: null,
    checked,
    received: false,
  });
  const shopping = {
    id: 8,
    name: "Everyday groceries",
    access: "OWNER",
    archived: false,
    shared: false,
    keepActive: true,
    items: [item(1, "Bread", false), item(2, "Rice", true)],
  };
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const request = route.request();
      const path = new globalThis.URL(request.url()).pathname;
      if (request.method() === "GET") {
        switch (path) {
          case "/api/session":
            return route.fulfill({ json: SESSION });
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
                  id: 8,
                  name: shopping.name,
                  access: "OWNER",
                  archived: false,
                  shared: false,
                  keepActive: true,
                  itemCount: shopping.items.length,
                  checkedCount: shopping.items.filter((row) => row.checked)
                    .length,
                },
                {
                  id: 9,
                  name: "Household groceries",
                  access: "EDITOR",
                  archived: false,
                  shared: true,
                  itemCount: 0,
                  checkedCount: 0,
                },
              ],
            });
          case "/api/shopping-lists/8":
            return route.fulfill({ json: shopping });
          case "/api/household":
            return route.fulfill({ json: { household: null } });
          case "/api/shopping-favorites":
          case "/api/ingredients":
          case "/api/pantry":
          case "/api/recipes":
          case "/api/shopping-history":
            return route.fulfill({ json: [] });
        }
      }
      if (
        request.method() === "PATCH" &&
        path === "/api/shopping-lists/8/items/1"
      ) {
        shopping.items[0]!.checked = request.postDataJSON().checked;
        return route.fulfill({ json: shopping });
      }
      return route.fulfill({ status: 404, json: {} });
    },
  );

  await page.goto("/shopping?list=8");
  await expect(
    page.getByRole("heading", { name: "Everyday groceries" }),
  ).toBeVisible();
  const groceries = page.locator(".compact-aisles");
  const mark = page.getByRole("checkbox", { name: "Mark Bread as bought" });
  await expect(mark).toBeVisible();
  const finish = page.getByRole("button", { name: "Finish shopping" });
  await expect(finish).toBeVisible();
  const finishRelativeToList = async () => {
    const [finishBox, groceriesBox] = await Promise.all([
      finish.boundingBox(),
      groceries.boundingBox(),
    ]);
    // During a re-render either element can be temporarily detached. Zero passes neither
    // direction assertion; polling must observe the actual nonzero relative position.
    return finishBox && groceriesBox ? finishBox.y - groceriesBox.y : 0;
  };
  await expect.poll(finishRelativeToList).toBeGreaterThan(0);
  await expect
    .poll(async () => (await mark.boundingBox())?.y ?? Infinity)
    .toBeLessThan(420);
  await expect(page.locator("#shopping-manual-name")).not.toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(listOptions(page)).toBeVisible();
  // Correcting one row should change the position of Finish, not create a new list.
  await mark.click();
  await expect.poll(finishRelativeToList).toBeLessThan(0);

  await openListManagement(page);
  await expect(page.getByText("Shared lists", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Household groceries", { exact: true }),
  ).toBeVisible();
  await closeListOptions(page);

  const plus = page.getByRole("button", { name: "Add an item", exact: true });
  await expect(plus).toBeInViewport();
  await plus.click();
  await expect(page.locator("#shopping-manual-name")).toBeFocused();
  await expect(page.locator("#shopping-manual-name")).toBeVisible();
});

test("household owner creates an invitation, member joins, and the shared pantry becomes primary until membership is removed", async ({
  page,
  browser,
  baseURL,
}) => {
  const ownerSession = {
    accountId: "43",
    email: "owner@example.invalid",
    avatar: null,
  };
  const sharedName = "Weekend kitchen";
  const code = "b".repeat(43);
  const expiry = "2030-01-01T12:00:00Z";
  const owner = { id: 1, email: ownerSession.email, role: "OWNER" };
  const recipient = { id: 2, email: SESSION.email, role: "MEMBER" };
  let created = false;
  let invited = false;
  let joined = false;
  let acceptCount = 0;
  let removalCount = 0;
  let flag = true;
  let householdPantryReads = 0;

  async function setup(target: Page, isOwner: boolean) {
    await target.addInitScript(() =>
      localStorage.setItem("jausi.locale", "en"),
    );
    const actor = isOwner ? ownerSession : SESSION;
    let signedIn = isOwner;
    const state = () => ({
      household:
        created && (isOwner || joined)
          ? {
              id: 7,
              name: sharedName,
              role: isOwner ? "OWNER" : "MEMBER",
              members: joined ? [owner, recipient] : [owner],
              invitationExpiresAt: isOwner && invited ? expiry : null,
              sharedPantryAvailable: joined,
            }
          : null,
    });

    await target.route(
      (url) => url.pathname.startsWith("/api/"),
      async (route) => {
        const request = route.request();
        const url = new globalThis.URL(request.url());
        expect(url.search).not.toContain(code);
        const path = url.pathname;
        const method = request.method();
        if (method === "GET") {
          switch (path) {
            case "/api/session":
              return signedIn
                ? route.fulfill({ json: actor })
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
                  experienceFlags: { "shopping-list": true, household: flag },
                },
              });
            case "/api/auth/permissions":
              return route.fulfill({
                json: { roles: ["USER"], adminConsole: false },
              });
            case "/api/household":
              return flag
                ? route.fulfill({ json: state() })
                : route.fulfill({ status: 404, json: {} });
            case "/api/household/invitation/preview":
              expect(request.headers()["x-jausi-invitation-code"]).toBe(code);
              return invited
                ? route.fulfill({ json: { name: sharedName } })
                : route.fulfill({ status: 404, json: {} });
            case "/api/pantry":
              return route.fulfill({
                json: [{ ingredientId: 1, name: "Personal tomato" }],
              });
            case "/api/household/pantry":
              householdPantryReads++;
              expect(created && joined && flag).toBe(true);
              return route.fulfill({
                json: [{ ingredientId: 108, name: "Shared rice" }],
              });
            case "/api/recipes":
            case "/api/ingredients":
            case "/api/shopping-lists":
              return route.fulfill({ json: [] });
          }
        }
        if (method === "POST" && path === "/api/session") {
          signedIn = true;
          return route.fulfill({ json: actor });
        }
        if (method === "POST" && path === "/api/household") {
          expect(isOwner).toBe(true);
          expect(request.postDataJSON()).toEqual({ name: sharedName });
          created = true;
          return route.fulfill({ status: 201, json: state() });
        }
        if (method === "POST" && path === "/api/household/invitation") {
          expect(isOwner && created).toBe(true);
          invited = true;
          return route.fulfill({ json: { code, expiresAt: expiry } });
        }
        if (method === "POST" && path === "/api/household/accept") {
          expect(isOwner).toBe(false);
          expect(signedIn).toBe(true);
          expect(request.postDataJSON()).toEqual({ code });
          expect(invited).toBe(true);
          acceptCount++;
          invited = false;
          joined = true;
          return route.fulfill({ json: state() });
        }
        if (method === "DELETE" && path === "/api/household/members/2") {
          expect(isOwner && joined).toBe(true);
          removalCount++;
          joined = false;
          return route.fulfill({ json: state() });
        }
        return route.fulfill({ status: 404, json: {} });
      },
    );
  }

  await setup(page, true);
  await page.goto("/pantry");
  const shared = page.getByRole("button", {
    name: "Shared pantry",
    exact: true,
  });
  const personal = page.getByRole("button", {
    name: "Personal pantry",
    exact: true,
  });
  await expect(
    page.getByText("Personal tomato", { exact: true }),
  ).toBeVisible();
  await expect(shared).toHaveCount(0);
  expect(householdPantryReads).toBe(0);

  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: "Household", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  const accountMenu = page.getByRole("region", {
    name: "Account menu",
    exact: true,
  });
  await expect(
    accountMenu.getByRole("link", { name: "Account", exact: true }),
  ).toBeVisible();
  const accountLinks = accountMenu.getByRole("link");
  await expect(accountLinks.nth(1)).toHaveText("Household");
  await accountMenu
    .getByRole("link", { name: "Household", exact: true })
    .click();
  await expect(page).toHaveURL(/\/household$/);
  await page.getByLabel("Household name").fill(sharedName);
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(
    page.getByRole("main").getByText(ownerSession.email, { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create invitation" }).click();
  await expect.poll(() => invited).toBe(true);

  // The receiving browser is an independent session and must explicitly join.
  const context = await browser.newContext({
    baseURL,
    locale: "en-US",
    viewport: { width: 360, height: 740 },
    serviceWorkers: "block",
  });
  try {
    const memberPage = await context.newPage();
    await setup(memberPage, false);
    await memberPage.goto(`/join-household#${code}`);
    await expect(
      memberPage.getByRole("main").getByText(new RegExp(sharedName)).first(),
    ).toBeVisible();
    expect(acceptCount).toBe(0);
    const main = memberPage.getByRole("main");
    const join = main.getByRole("button", { name: "Join household" });
    await expect(join).toHaveCount(0);
    await expect(
      main.getByRole("button", { name: /create.*account/i }),
    ).toBeVisible();
    await main.getByRole("button", { name: /sign in|log in/i }).click();
    expect(new globalThis.URL(memberPage.url()).search).not.toContain(code);
    await memberPage
      .getByLabel("Email address", { exact: true })
      .fill(SESSION.email);
    await memberPage
      .getByLabel("Password", { exact: true })
      .fill("synthetic-password");
    await memberPage
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await expect(join).toBeEnabled();
    expect(acceptCount).toBe(0);
    await join.click();
    await expect(memberPage).toHaveURL(/\/(?:household|pantry)(?:[?#].*)?$/);
    expect(acceptCount).toBe(1);
    await memberPage.goto("/household");
    await expect(
      memberPage.getByRole("main").getByText(SESSION.email, { exact: true }),
    ).toBeVisible();
    await expect(
      memberPage.getByRole("button", { name: "Leave household" }),
    ).toBeVisible();
    await expect(
      memberPage.getByRole("button", { name: "Create invitation" }),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }

  await page.goto("/pantry");
  await expect(shared).toBeVisible();
  await expect(page.getByText("Shared rice", { exact: true })).toBeVisible();
  await expect(page.getByText("Personal tomato", { exact: true })).toHaveCount(
    0,
  );
  await personal.click();
  await expect(
    page.getByText("Personal tomato", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Shared rice", { exact: true })).toHaveCount(0);
  await shared.click();
  await expect(page.getByText("Shared rice", { exact: true })).toBeVisible();

  await page.goto("/household");
  await expect(page.getByText(SESSION.email, { exact: true })).toBeVisible();
  const remove = page.getByRole("button", {
    name: /^remove (?:member|access for)/i,
  });
  await remove.click();
  // Authorizing a destructive action requires a second explicit confirmation.
  expect(removalCount).toBe(0);
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText(SESSION.email, { exact: true })).toHaveCount(0);
  expect(removalCount).toBe(1);
  await page.goto("/pantry");
  await expect(
    page.getByText("Personal tomato", { exact: true }),
  ).toBeVisible();
  await expect(shared).toHaveCount(0);

  flag = false;
  const reads = householdPantryReads;
  await page.reload();
  await expect(
    page.getByText("Personal tomato", { exact: true }),
  ).toBeVisible();
  await expect(shared).toHaveCount(0);
  expect(householdPantryReads).toBe(reads);
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await expect(
    accountMenu.getByRole("link", { name: "Household", exact: true }),
  ).toHaveCount(0);
});

// Both feature states deserve the same compact, reachable shopping workspace.
for (const household of [false, true]) {
  test(`list options, sharing and quick add remain reachable with household ${household ? "on" : "off"}`, async ({
    page,
  }) => {
    const item = (id: number) => ({
      id,
      name: `Grocery ${id}`,
      ingredientId: null,
      category: "PANTRY",
      quantityText: null,
      amount: null,
      unit: null,
      stockAmount: null,
      packSize: null,
      missingAmount: null,
      packages: null,
      checked: false,
      received: false,
    });
    const shopping = {
      id: 8,
      name: "Everyday groceries",
      access: "OWNER",
      archived: false,
      shared: false,
      keepActive: false,
      items: Array.from({ length: 32 }, (_, index) => item(index + 1)),
    };
    const expiresAt = "2030-01-01T12:00:00Z";
    const guestToken = "g".repeat(43);
    let memberActive = false;
    let guestActive = false;
    let retentionUpdates = 0;
    let memberInvitationCount = 0;
    let guestInvitationCount = 0;
    await page.addInitScript(() => localStorage.setItem("jausi.locale", "en"));
    await page.route(
      (url) => url.pathname.startsWith("/api/"),
      async (route) => {
        const request = route.request();
        const path = new globalThis.URL(request.url()).pathname;
        const method = request.method();
        if (method === "GET") {
          switch (path) {
            case "/api/session":
              return route.fulfill({ json: SESSION });
            case "/api/auth/options":
              return route.fulfill({ json: { enabled: false } });
            case "/api/auth/features":
              return route.fulfill({
                json: {
                  developerPreview: false,
                  preferenceWizard: false,
                  experienceFlags: {
                    "shopping-list": true,
                    "shopping-guest": true,
                    household,
                  },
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
                    id: shopping.id,
                    name: shopping.name,
                    access: shopping.access,
                    archived: shopping.archived,
                    shared: shopping.shared,
                    keepActive: shopping.keepActive,
                    itemCount: shopping.items.length,
                    checkedCount: 0,
                  },
                ],
              });
            case "/api/shopping-lists/8":
              return route.fulfill({ json: shopping });
            case "/api/shopping-lists/8/members":
              return route.fulfill({
                json: {
                  members: [],
                  invitationExpiresAt: memberActive ? expiresAt : null,
                },
              });
            case "/api/shopping-lists/8/guest-link":
              return route.fulfill({
                json: { expiresAt: guestActive ? expiresAt : null },
              });
            case "/api/household":
              expect(household).toBe(true);
              return route.fulfill({ json: { household: null } });
            case "/api/pantry":
            case "/api/shopping-favorites":
            case "/api/recipes":
            case "/api/ingredients":
            case "/api/shopping-history":
              return route.fulfill({ json: [] });
          }
        }
        if (method === "PUT" && path === "/api/shopping-lists/8/retention") {
          expect(request.postDataJSON()).toEqual({ keepActive: true });
          shopping.keepActive = true;
          retentionUpdates++;
          return route.fulfill({ json: shopping });
        }
        if (
          method === "POST" &&
          path === "/api/shopping-lists/8/members/invitation"
        ) {
          memberActive = true;
          memberInvitationCount++;
          return route.fulfill({ json: { code: CODE, expiresAt } });
        }
        if (method === "POST" && path === "/api/shopping-lists/8/guest-link") {
          expect(request.postDataJSON()).toEqual({ validForHours: 720 });
          guestActive = true;
          guestInvitationCount++;
          return route.fulfill({ json: { token: guestToken, expiresAt } });
        }
        return route.fulfill({ status: 404, json: {} });
      },
    );

    const heading = page.getByRole("heading", {
      name: shopping.name,
      exact: true,
    });
    const groceries = page.locator(".compact-aisles");
    const first = page.getByRole("checkbox", {
      name: "Mark Grocery 1 as bought",
      exact: true,
    });
    const last = page.getByRole("checkbox", {
      name: "Mark Grocery 32 as bought",
      exact: true,
    });
    const plus = page.getByRole("button", { name: "Add an item", exact: true });
    const nameInput = page.locator("#shopping-manual-name");

    async function expectDock(width: number) {
      await expect(plus).toBeInViewport();
      await expect(plus).toBeEnabled();
      // The control must actually be on screen and hit-testable, not simply rendered.
      expect(
        await plus.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const hit = document.elementFromPoint(
            rect.x + rect.width / 2,
            rect.y + rect.height / 2,
          );
          return (
            (hit === element || element.contains(hit)) &&
            rect.bottom <= window.innerHeight &&
            rect.top >= 0
          );
        }),
      ).toBe(true);
      const [addBox, listBox] = await Promise.all([
        plus.boundingBox(),
        groceries.boundingBox(),
      ]);
      expect(addBox).not.toBeNull();
      expect(listBox).not.toBeNull();
      expect(addBox!.x).toBeGreaterThanOrEqual(listBox!.x - 2);
      expect(addBox!.x + addBox!.width).toBeLessThanOrEqual(
        listBox!.x + listBox!.width + 2,
      );
      expect(addBox!.height).toBeGreaterThanOrEqual(44);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      const nav = page.locator(".main-nav--bar");
      await expect(nav).toBeVisible();
      const navBox = await nav.boundingBox();
      expect(navBox).not.toBeNull();
      // The same navigation element is fixed at the bottom on phones and sits
      // in the top header from 1024 px; the dock must clear it in either layout.
      if (width < 1024) {
        expect(addBox!.y + addBox!.height).toBeLessThanOrEqual(navBox!.y);
      } else {
        expect(addBox!.y).toBeGreaterThanOrEqual(navBox!.y + navBox!.height);
      }
    }

    for (const width of [320, 360, 1280]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto("/shopping?list=8");
      await expect(heading).toBeVisible();
      await expect(first).toBeInViewport();
      await expect
        .poll(async () => (await first.boundingBox())?.y ?? Infinity)
        .toBeLessThan(420);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Manage lists", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByText("Share this list", { exact: true }),
      ).not.toBeVisible();
      await expect(
        page.getByText("Members with editing access", { exact: true }),
      ).not.toBeVisible();
      await expect(nameInput).not.toBeVisible();
      const before = await groceries.boundingBox();
      await listOptions(page).click();
      const menu = page.getByRole("dialog", {
        name: "List options",
        exact: true,
      });
      await expect(menu).toBeVisible();
      const menuBox = await menu.boundingBox();
      expect(menuBox).not.toBeNull();
      expect(menuBox!.x).toBeGreaterThanOrEqual(0);
      expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(width);
      expect(menuBox!.y).toBeGreaterThanOrEqual(0);
      expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(740);
      await expect(
        menu.getByRole("button", { name: "Manage lists", exact: true }),
      ).toBeVisible();
      await expect(
        menu.getByRole("button", { name: "Refresh", exact: true }),
      ).toBeVisible();
      const whileOpen = await groceries.boundingBox();
      expect(whileOpen?.y).toBe(before?.y);
      await closeListOptions(page);
      await expectDock(width);
      await last.scrollIntoViewIfNeeded();
      await expectDock(width);
      await plus.click();
      await expect(nameInput).toBeFocused();
      await expect(nameInput).toBeInViewport();
      await page
        .getByRole("button", { name: "Close add item", exact: true })
        .click();
      await expect(plus).toBeFocused();
      await expectDock(width);
    }

    await page.goto("/shopping?list=8");
    await expect(heading).toBeVisible();
    await listOptions(page).click();
    await page
      .getByRole("button", {
        name: "Share with a household member",
        exact: true,
      })
      .click();
    // Membership and guest capabilities are intentionally separate views.
    await expect(
      page.getByText("Private shopping link", { exact: true }),
    ).not.toBeVisible();
    await page
      .getByRole("button", { name: "Create invitation", exact: true })
      .click();
    await expect(page.locator("#shopping-member-code")).toHaveValue(
      household ? new RegExp(`/join-shopping#${CODE}$`) : CODE,
    );
    expect(memberInvitationCount).toBe(1);
    await closeListOptions(page);

    await listOptions(page).click();
    await page
      .getByRole("button", { name: "Share this list", exact: true })
      .click();
    await expect(
      page.getByText("Members with editing access", { exact: true }),
    ).not.toBeVisible();
    await page.getByLabel("Link validity").selectOption("720");
    await page
      .getByRole("button", { name: "Create private link", exact: true })
      .click();
    await expect(page.getByLabel("Private shopping link")).toHaveValue(
      new RegExp(`/shared-shopping#${guestToken}$`),
    );
    await expect(
      page.getByRole("button", { name: "Revoke link", exact: true }),
    ).toBeVisible();
    expect(guestInvitationCount).toBe(1);
    await closeListOptions(page);

    await listOptions(page).click();
    await page.getByRole("button", { name: "Edit list", exact: true }).click();
    const retention = page.getByRole("checkbox", {
      name: "Keep this list active after shopping",
      exact: true,
    });
    await expect(retention).toBeVisible();
    await retention.check();
    await expect(retention).toBeChecked();
    await expect.poll(() => retentionUpdates).toBe(1);
    await closeListOptions(page);

    await page
      .getByRole("button", { name: "Account menu", exact: true })
      .click();
    const accountMenu = page.getByRole("region", {
      name: "Account menu",
      exact: true,
    });
    await expect(
      accountMenu.getByRole("link", { name: "Household", exact: true }),
    ).toHaveCount(household ? 1 : 0);
    if (household)
      await expect(accountMenu.getByRole("link").nth(1)).toHaveText(
        "Household",
      );
    await accountMenu
      .getByRole("link", { name: "Account", exact: true })
      .click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(
      page
        .getByRole("main")
        .getByRole("link", { name: "Household", exact: true }),
    ).toHaveCount(0);
  });
}
