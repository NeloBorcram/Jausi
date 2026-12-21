import {
  expect,
  test,
  type Browser,
  type Frame,
  type Locator,
  type Page,
} from "@playwright/test";
import {
  addIngredient,
  offlineBadge,
  PASSWORD,
  register,
  uniqueEmail,
  openEditPage,
} from "./helpers";

// A save answered with 401 (session expired) keeps the user on the form with all input,
// so nothing is lost; signing in happens in a second tab.

/** Ends the session like an expiry: every cookie but the CSRF token goes. */
async function expireSession(page: Page): Promise<void> {
  const cookies = await page.context().cookies();
  const session = cookies.filter((cookie) => cookie.name !== "XSRF-TOKEN");
  expect(session.length, "session cookie").toBeGreaterThan(0);
  for (const { name } of session) {
    await page.context().clearCookies({ name });
  }
}

async function saveAnsweredWith401(page: Page): Promise<void> {
  const answer = page.waitForResponse(
    (response) =>
      response.url().includes("/api/") &&
      response.url().includes("/recipes") &&
      response.request().method() !== "GET",
  );
  await page.getByRole("button", { name: "Speichern" }).click();
  expect((await answer).status()).toBe(401);
}

async function fillForm(page: Page, name: string): Promise<void> {
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await addIngredient(page, "Ei");
  await page.getByLabel("Menge für Ei").fill("2");
  await page.getByLabel("Einheit für Ei").fill("Stück");
}

async function expectInput(page: Page, name: string): Promise<void> {
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(name);
  await expect(
    page.getByRole("textbox", { name: "Zubereitung", exact: true }),
  ).toHaveValue("Alles in die Pfanne.");
  await expect(page.getByLabel("Menge für Ei")).toHaveValue("2");
  await expect(page.getByLabel("Einheit für Ei")).toHaveValue("Stück");
}

/** The message after a save without a session. */
function signedOutAlert(page: Page) {
  return page
    .getByRole("alert")
    .filter({ hasText: /abgemeldet/i })
    .filter({ hasText: /speicher/i });
}

function signInLink(page: Page) {
  return signedOutAlert(page).getByRole("link", {
    name: "Anmelden",
    exact: true,
  });
}

/** The message is next to the save button, on screen and clear of the bottom navigation. */
async function expectAtSaveButton(page: Page, alert: Locator): Promise<void> {
  await expect(alert).toBeVisible();
  await expect(alert).toBeInViewport({ ratio: 1 });
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
  await expect(async () => {
    const message = (await alert.boundingBox())!;
    const button = (await page
      .getByRole("button", { name: "Speichern" })
      .boundingBox())!;
    const bar = (await nav.boundingBox())!;
    expect(
      message.y + message.height,
      "above the bottom bar",
    ).toBeLessThanOrEqual(bar.y);
    const gap = Math.max(
      button.y - (message.y + message.height),
      message.y - (button.y + button.height),
    );
    expect(gap, "distance to the save button").toBeLessThanOrEqual(64);
  }).toPass({ timeout: 3_000 });
}

/** The user stays on the form, sees why nothing was saved and loses no input. */
async function expectSignedOutMessage(
  page: Page,
  formUrl: string,
  name: string,
): Promise<void> {
  await expectAtSaveButton(page, signedOutAlert(page));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(formUrl);
  await expectInput(page, name);
  const link = signInLink(page);
  await expect(link).toHaveAttribute("href", "/login");
  await expect(link).toHaveAttribute("target", "_blank");
}

/** Follows the link into a new tab and signs in there. */
async function signInInNewTab(page: Page, email: string): Promise<Page> {
  const opened = page.context().waitForEvent("page");
  await signInLink(page).click();
  const tab = await opened;
  await tab.getByLabel("E-Mail-Adresse").fill(email);
  await tab.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await tab.getByRole("button", { name: "Anmelden" }).click();
  await expect(tab.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  return tab;
}

/** Signs in in a new tab, then saves again in the first tab, without a reload there. */
async function signInInNewTabAndSave(
  page: Page,
  email: string,
  name: string,
): Promise<void> {
  const formUrl = page.url();
  const visited: string[] = [];
  const record = (frame: Frame) => {
    if (frame === page.mainFrame()) visited.push(frame.url());
  };
  page.on("framenavigated", record);
  await page.evaluate(() => {
    document.body.dataset.notReloaded = "true";
  });

  const tab = await signInInNewTab(page, email);
  await tab.close();

  await expect(page).toHaveURL(formUrl);
  await expectInput(page, name);
  expect(visited, "the first tab was not redirected").toEqual([]);
  await expect(page.locator("body")).toHaveAttribute(
    "data-not-reloaded",
    "true",
  );
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(/\/recipes\/\d+$/);
  // Saved from the same document, so with the CSRF token of the new session.
  await expect(page.locator("body")).toHaveAttribute(
    "data-not-reloaded",
    "true",
  );
  expect(
    visited.filter((url) => url.includes("/login")),
    "never sent to the login page",
  ).toEqual([]);
  page.off("framenavigated", record);
  // Read back from the server, not from the state of the form.
  await page.reload();
  await expect(
    page.getByRole("heading", { name, level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByText("2 Stück")).toBeVisible();
  await expect(page.getByText("Alles in die Pfanne.")).toBeVisible();
}

/** Signing in with another account in the new tab must not move the recipe there. */
async function signInWithOtherAccountAndSave(
  page: Page,
  browser: Browser,
  name: string,
): Promise<void> {
  const formUrl = page.url();
  const other = uniqueEmail();
  const context = await browser.newContext();
  await register(await context.newPage(), other);
  await context.close();

  const tab = await signInInNewTab(page, other);
  await page.bringToFront();
  await page.getByRole("button", { name: "Speichern" }).click();

  const alert = page
    .getByRole("alert")
    .filter({ hasText: /Konto/ })
    .filter({ hasText: /(nicht|nichts)\b.*gespeichert/i });
  await expectAtSaveButton(page, alert);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(formUrl);
  await expectInput(page, name);

  const stored = await tab.request.get("/api/recipes");
  expect(stored.status()).toBe(200);
  expect(await stored.text(), "other account").not.toContain(name);
}

async function openCreateForm(page: Page): Promise<string> {
  const email = uniqueEmail();
  await register(page, email);
  await page.goto("/recipes/new");
  await fillForm(page, "Omelett");
  return email;
}

async function openChangedEditForm(page: Page): Promise<string> {
  const email = await openCreateForm(page);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Omelett", level: 1 }),
  ).toBeVisible();
  await openEditPage(page);
  await expect(page).toHaveURL(/\/recipes\/\d+\/edit$/);
  await page.getByLabel("Name", { exact: true }).fill("Bauernomelett");
  return email;
}

test.describe("saving a recipe after the session expired", () => {
  test("create: stays on the form with all input and says it was not saved", async ({
    page,
  }) => {
    await openCreateForm(page);
    const formUrl = page.url();
    await expireSession(page);
    await saveAnsweredWith401(page);
    await expectSignedOutMessage(page, formUrl, "Omelett");
  });

  test("edit: stays on the form with all input and says it was not saved", async ({
    page,
  }) => {
    await openChangedEditForm(page);
    const formUrl = page.url();
    await expireSession(page);
    await saveAnsweredWith401(page);
    await expectSignedOutMessage(page, formUrl, "Bauernomelett");
  });

  test("create: after signing in in a new tab, saving again stores the recipe", async ({
    page,
  }) => {
    const email = await openCreateForm(page);
    const formUrl = page.url();
    await expireSession(page);
    await saveAnsweredWith401(page);
    await expectSignedOutMessage(page, formUrl, "Omelett");
    await signInInNewTabAndSave(page, email, "Omelett");
  });

  test("edit: after signing in in a new tab, saving again stores the recipe", async ({
    page,
  }) => {
    const email = await openChangedEditForm(page);
    const formUrl = page.url();
    await expireSession(page);
    await saveAnsweredWith401(page);
    await expectSignedOutMessage(page, formUrl, "Bauernomelett");
    await signInInNewTabAndSave(page, email, "Bauernomelett");
  });

  test("create: another account in the new tab gets nothing, input stays", async ({
    page,
    browser,
  }) => {
    await openCreateForm(page);
    await expireSession(page);
    await saveAnsweredWith401(page);
    await expect(signInLink(page)).toBeVisible();
    await signInWithOtherAccountAndSave(page, browser, "Omelett");
  });

  test("edit: another account in the new tab gets nothing, input stays", async ({
    page,
    browser,
  }) => {
    await openChangedEditForm(page);
    await expireSession(page);
    await saveAnsweredWith401(page);
    await expect(signInLink(page)).toBeVisible();
    await signInWithOtherAccountAndSave(page, browser, "Bauernomelett");
  });
});

// The session can also end while offline, without any save: the reconnect finds it out.

/** Goes offline, lets the session end and reconnects, which asks the server for the session. */
async function expireWhileOffline(page: Page): Promise<void> {
  await page.context().setOffline(true);
  await expect(offlineBadge(page)).toBeVisible();
  await expireSession(page);
  const answer = page.waitForResponse((response) =>
    response.url().endsWith("/api/session"),
  );
  await page.context().setOffline(false);
  expect((await answer).status()).toBe(401);
}

/** The same message as after a save, with all input kept and no question to leave. */
async function expectSignedOutAfterReconnect(
  page: Page,
  formUrl: string,
  name: string,
): Promise<void> {
  await expect(signedOutAlert(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page).toHaveURL(formUrl);
  await expectInput(page, name);
  await expect(signInLink(page)).toHaveAttribute("href", "/login");
  await expect(signInLink(page)).toHaveAttribute("target", "_blank");
}

test.describe("the session expired while offline", () => {
  test("create: reconnecting keeps the input and says to sign in", async ({
    page,
  }) => {
    const email = await openCreateForm(page);
    const formUrl = page.url();
    await expireWhileOffline(page);
    await expectSignedOutAfterReconnect(page, formUrl, "Omelett");
    await signInInNewTabAndSave(page, email, "Omelett");
  });

  test("edit: reconnecting keeps the input and says to sign in", async ({
    page,
  }) => {
    const email = await openChangedEditForm(page);
    const formUrl = page.url();
    await expireWhileOffline(page);
    await expectSignedOutAfterReconnect(page, formUrl, "Bauernomelett");
    await signInInNewTabAndSave(page, email, "Bauernomelett");
  });
});

test.describe("save button at 360x780 with the signed-out message", () => {
  test.use({ viewport: { width: 360, height: 780 } });

  for (const [label, open] of [
    ["create", openCreateForm],
    ["edit", openChangedEditForm],
  ] as const) {
    test(`${label}: stays fully above the bottom navigation`, async ({
      page,
    }) => {
      await open(page);
      await expireSession(page);
      await saveAnsweredWith401(page);
      await expect(signInLink(page)).toBeVisible();
      const button = page.getByRole("button", { name: "Speichern" });
      const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
      await expect(button).toBeInViewport({ ratio: 1 });
      await expect(async () => {
        const box = (await button.boundingBox())!;
        const bar = (await nav.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
      }).toPass({ timeout: 3_000 });
    });
  }
});
