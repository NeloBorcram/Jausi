import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Cookie,
  type Page,
} from "@playwright/test";
import {
  addIngredient,
  login,
  PASSWORD,
  register,
  uniqueEmail,
} from "./helpers";

// While the "signed out" or "other account" message shows on a recipe form, every return to
// the tab checks the session again.

const SIGNED_OUT = "Du wurdest abgemeldet.";
const OTHER_ACCOUNT =
  "Nicht gespeichert: Inzwischen ist ein anderes Konto angemeldet.";

const alert = (page: Page, text: string) =>
  page.getByRole("alert").filter({ hasText: text });
const accountLink = (page: Page) =>
  page.getByRole("banner").getByRole("link", { name: "Konto", exact: true });
const loginLink = (page: Page) =>
  page.getByRole("banner").getByRole("link", { name: "Anmelden" });

// Headless browsers do not report a tab switch, so send what a real one sends.
const RETURNS = {
  "window focus": (page: Page) =>
    page.evaluate(() => {
      window.dispatchEvent(new Event("focus"));
    }),
  "visibility change": (page: Page) =>
    page.evaluate(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    }),
};

async function openForm(page: Page): Promise<Cookie[]> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Omelett");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await addIngredient(page, "Ei");
  return page.context().cookies();
}

/** Another account, signed in elsewhere; its cookies stand for a sign-in in this browser. */
async function otherAccount(browser: Browser): Promise<BrowserContext> {
  const other = await browser.newContext();
  await register(await other.newPage(), uniqueEmail());
  return other;
}

async function useCookies(page: Page, cookies: Cookie[]): Promise<void> {
  await page.context().clearCookies();
  await page.context().addCookies(cookies);
}

/** Ends the session like an expiry: every cookie but the CSRF token goes. */
async function expireSession(page: Page): Promise<void> {
  const cookies = await page.context().cookies();
  await useCookies(
    page,
    cookies.filter((c) => c.name === "XSRF-TOKEN"),
  );
}

async function expectInputKept(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/recipes\/new$/);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Omelett");
  await expect(
    page.getByRole("textbox", { name: "Zubereitung", exact: true }),
  ).toHaveValue("Alles in die Pfanne.");
}

async function expectSignedInAgain(page: Page): Promise<void> {
  await expect(alert(page, OTHER_ACCOUNT)).toHaveCount(0);
  await expect(alert(page, SIGNED_OUT)).toHaveCount(0);
  await expect(accountLink(page)).toBeVisible();
  await expect(loginLink(page)).toHaveCount(0);
  await expectInputKept(page);
}

const save = (page: Page) =>
  page.getByRole("button", { name: "Speichern" }).click();

for (const [event, comeBack] of Object.entries(RETURNS)) {
  test(`other account message: gone on ${event} once the same account is back`, async ({
    page,
    browser,
  }) => {
    const own = await openForm(page);
    const other = await otherAccount(browser);
    await useCookies(page, await other.cookies());
    await save(page);
    await expect(alert(page, OTHER_ACCOUNT)).toBeVisible();

    await useCookies(page, own);
    await comeBack(page);

    await expectSignedInAgain(page);
    await other.close();
  });

  test(`signed out message: on ${event} with another account, the other account message appears`, async ({
    page,
    browser,
  }) => {
    await openForm(page);
    await expireSession(page);
    await save(page);
    await expect(alert(page, SIGNED_OUT)).toBeVisible();

    const other = await otherAccount(browser);
    await useCookies(page, await other.cookies());
    await comeBack(page);

    await expect(alert(page, OTHER_ACCOUNT)).toBeVisible();
    await expect(alert(page, SIGNED_OUT)).toHaveCount(0);
    await expectInputKept(page);
    const stored = await other.request.get("/api/recipes");
    expect(await stored.json(), "recipes of the other account").toEqual([]);
    await other.close();
  });
}

test("every return checks again: other account first, then the same one", async ({
  page,
  browser,
}) => {
  const own = await openForm(page);
  await expireSession(page);
  await save(page);
  await expect(alert(page, SIGNED_OUT)).toBeVisible();

  const other = await otherAccount(browser);
  await useCookies(page, await other.cookies());
  await RETURNS["window focus"](page);
  await expect(alert(page, OTHER_ACCOUNT)).toBeVisible();

  await useCookies(page, own);
  await RETURNS["window focus"](page);

  await expectSignedInAgain(page);
  await other.close();
});

async function signOutIn(tab: Page): Promise<void> {
  await tab.goto("/account");
  await tab.getByRole("button", { name: "Abmelden" }).click();
  await expect(tab.getByRole("heading", { name: "Anmelden" })).toBeVisible();
}

async function signInIn(tab: Page, email: string): Promise<void> {
  await login(tab, email, PASSWORD);
  await expect(tab.getByRole("heading", { name: "Vorrat" })).toBeVisible();
}

test("accounts switched in a second tab: back on the own account, message gone and header signed in", async ({
  page,
  browser,
}) => {
  const own = uniqueEmail();
  await register(page, own);
  const foreign = uniqueEmail();
  const elsewhere = await browser.newContext();
  await register(await elsewhere.newPage(), foreign);
  await elsewhere.close();
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Omelett");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await addIngredient(page, "Ei");

  const tab = await page.context().newPage();
  await signOutIn(tab);
  await signInIn(tab, foreign);
  await page.bringToFront();
  await save(page);
  await expect(alert(page, OTHER_ACCOUNT)).toBeVisible();

  await signOutIn(tab);
  await signInIn(tab, own);
  await tab.close();
  await page.bringToFront();
  await RETURNS["visibility change"](page);
  await RETURNS["window focus"](page);

  await expectSignedInAgain(page);
});

// Follow-up: whenever the app takes this tab to be signed out, also without any session
// message, a return to the tab checks the session again.

/** Signs in in a second tab of the same browser, then returns to the first one. */
async function signInElsewhereAndReturn(
  page: Page,
  email: string,
): Promise<void> {
  const tab = await page.context().newPage();
  await signInIn(tab, email);
  await tab.close();
  await page.bringToFront();
  await RETURNS["window focus"](page);
}

async function expectSignedInHeader(page: Page): Promise<void> {
  await expect(accountLink(page)).toBeVisible();
  await expect(loginLink(page)).toHaveCount(0);
}

test("signed out on the login page: signed in elsewhere, the header follows on return", async ({
  page,
  browser,
}) => {
  const email = uniqueEmail();
  const elsewhere = await browser.newContext();
  await register(await elsewhere.newPage(), email);
  await elsewhere.close();
  await page.goto("/login");
  // Signed out, the header of the login page shows only the logo.
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("navigation")).toHaveCount(0);
  await expect(accountLink(page)).toHaveCount(0);

  await signInElsewhereAndReturn(page, email);

  await expectSignedInHeader(page);
});

test("expired form left for a page without a message: signed in elsewhere, the header follows on return", async ({
  page,
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Omelett");
  await expireSession(page);
  await save(page);
  await expect(alert(page, SIGNED_OUT)).toBeVisible();
  await page.getByRole("link", { name: "Datenschutz", exact: true }).click();
  await page.getByRole("button", { name: "Verwerfen" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(alert(page, SIGNED_OUT)).toHaveCount(0);
  await expect(accountLink(page)).toHaveCount(0);

  await signInElsewhereAndReturn(page, email);

  await expectSignedInHeader(page);
  await expect(page).toHaveURL(/\/privacy$/);
});

// The register page left open in this tab leads on like the login page once another tab has
// signed in.
for (const [event, comeBack] of Object.entries(RETURNS)) {
  for (const path of ["/login", "/register"]) {
    test(`${path} left open: signed in elsewhere, leads on to the pantry on ${event}`, async ({
      page,
      browser,
    }) => {
      const email = uniqueEmail();
      const elsewhere = await browser.newContext();
      await register(await elsewhere.newPage(), email);
      await elsewhere.close();
      await page.goto(path);
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toHaveText(
        path === "/login" ? "Anmelden" : "Konto anlegen",
      );
      // Signed out is known: the header of the form pages shows only the logo.
      await expect(
        page.getByRole("banner").getByRole("navigation"),
      ).toHaveCount(0);

      const tab = await page.context().newPage();
      await signInIn(tab, email);
      await tab.close();
      await page.bringToFront();
      await comeBack(page);

      await expect(page).toHaveURL(/\/pantry$/);
      await expect(heading).toHaveText("Vorrat");
      await expectSignedInHeader(page);
    });
  }
}
