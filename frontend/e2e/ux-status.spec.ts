import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  PASSWORD,
  register,
  uniqueEmail,
  offlineBadge,
} from "./helpers";

// UX findings 1, 7, 14, 15, 20: session state, expired-session hint, loading and retry,
// one offline banner with disabled write actions, dedicated not-found view.

const SERVER_ERROR = { error: { code: "UNKNOWN", fields: [] } };
const UNAUTHENTICATED = { error: { code: "UNAUTHENTICATED", fields: [] } };

function nav(page: Page): Locator {
  return page.getByRole("navigation", { name: "Hauptnavigation" });
}

/** The account icon lives in the page header, outside the main navigation. */
function header(page: Page): Locator {
  return page.getByRole("banner");
}

/** Passes when the control is gone or disabled (write actions must not be usable). */
async function expectNotUsable(control: Locator): Promise<void> {
  if ((await control.count()) > 0) await expect(control.first()).toBeDisabled();
}

/** The badge is the only offline notice: announced once, no second message with the same words. */
async function expectOneNotice(page: Page): Promise<void> {
  await expect(offlineBadge(page)).toBeVisible();
  await expect(
    page.getByRole("status").filter({
      has: page.getByRole("button", {
        name: "Offline – nur lesen. Erklärung anzeigen",
      }),
    }),
  ).toHaveCount(1);
  // At 360 px the badge reads "Offline" next to the lock (#165).
  await expect(
    page.getByText("Offline", { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(page.getByRole("alert")).toHaveCount(0);
}

/** In-app navigation without a request, usable while offline. */
async function openInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((target) => {
    history.pushState({}, "", target);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** Konto is shown and, checked once (no retrying), no login or register link is there. */
async function expectKnownSignedInNav(page: Page): Promise<void> {
  const links = nav(page);
  await expect(
    header(page).getByRole("link", { name: "Konto", exact: true }),
  ).toBeVisible();
  expect(await links.getByRole("link", { name: "Anmelden" }).count()).toBe(0);
  expect(await links.getByRole("link", { name: "Konto anlegen" }).count()).toBe(
    0,
  );
}

test.describe("finding 1: session state", () => {
  test("server error on GET /session keeps the account navigation", async ({
    page,
  }) => {
    const email = uniqueEmail();
    await register(page, email);
    await page.route("**/api/session", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ status: 500, json: SERVER_ERROR })
        : route.continue(),
    );
    await Promise.all([page.waitForResponse("**/api/session"), page.reload()]);
    await expectKnownSignedInNav(page);

    await page.goto("/account");
    await expect(
      page.getByRole("heading", { name: "Konto", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
  });

  test("an unreachable server on GET /session keeps the account navigation", async ({
    page,
  }) => {
    const email = uniqueEmail();
    await register(page, email);
    await page.route("**/api/session", (route) =>
      route.request().method() === "GET"
        ? route.abort("failed")
        : route.continue(),
    );
    await Promise.all([
      page.waitForEvent("requestfailed", (r) =>
        r.url().includes("/api/session"),
      ),
      page.reload(),
    ]);
    await expectKnownSignedInNav(page);

    await page.goto("/account");
    await expect(page.getByText(email)).toBeVisible();
  });

  test("while GET /session is still loading the navigation does not look signed out", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.route("**/api/session", async (route) => {
      if (route.request().method() === "GET") {
        await new Promise((resolve) => setTimeout(resolve, 6000));
      }
      await route.continue();
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expectKnownSignedInNav(page);
  });

  test("a visitor who is signed out gets no account navigation", async ({
    page,
  }) => {
    await page.goto("/privacy");
    await expect(
      header(page).getByRole("link", { name: "Anmelden", exact: true }),
    ).toBeVisible();
    await expect(
      header(page).getByRole("link", { name: "Konto", exact: true }),
    ).toHaveCount(0);
  });
});

test.describe("finding 7: expired session", () => {
  test("shows a hint on the login page and returns to the page after login", async ({
    page,
  }) => {
    const email = uniqueEmail();
    await register(page, email);
    const expire = (route: import("@playwright/test").Route) =>
      route.fulfill({ status: 401, json: UNAUTHENTICATED });
    await page.route(/\/api\/recipes(\?.*)?$/, expire);
    await page.route("**/api/session", (route) =>
      route.request().method() === "GET" ? expire(route) : route.continue(),
    );

    await page.goto("/recipes");
    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.getByText("Du wurdest abgemeldet, bitte melde dich neu an"),
    ).toBeVisible();

    await page.unroute(/\/api\/recipes(\?.*)?$/);
    await page.unroute("**/api/session");
    await page.getByLabel("E-Mail-Adresse").fill(email);
    await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Anmelden" }).click();

    await expect(page).toHaveURL(/\/recipes$/);
    await expect(
      page.getByRole("heading", { name: "Rezeptarchiv" }),
    ).toBeVisible();
  });

  test("a plain visit to the login page shows no expiry hint", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
    await expect(page.getByText(/Du wurdest abgemeldet/)).toHaveCount(0);
  });
});

test.describe("finding 14: pantry loading and retry", () => {
  test("shows a loading indicator while the pantry loads", async ({ page }) => {
    await register(page, uniqueEmail());
    await page.route("**/api/pantry", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await page.goto("/pantry");
    await expect(page.getByText(/Wird geladen/)).toBeVisible();
    await expect(page.getByText(/Wird geladen/)).toHaveCount(0);
  });

  test("a server error offers 'Erneut versuchen' and the retry shows the list", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await addIngredient(page, "Reis");
    await expect(page.getByText("Reis", { exact: true })).toBeVisible();
    await page.route("**/api/pantry", (route) =>
      route.fulfill({ status: 500, json: SERVER_ERROR }),
    );
    await page.goto("/pantry");
    const retry = page.getByRole("button", { name: "Erneut versuchen" });
    await expect(retry).toBeVisible();

    await page.unroute("**/api/pantry");
    await retry.click();
    await expect(page.getByText("Reis", { exact: true })).toBeVisible();
    await expect(retry).toHaveCount(0);
  });

  test("an unreachable server without a local copy offers 'Erneut versuchen'", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    // The first pantry load writes a local copy; clear it only after that load has finished.
    await expect(page.getByText("Noch keine Zutaten im Vorrat")).toBeVisible();
    await page.evaluate(() => localStorage.clear());
    await page.route("**/api/pantry", (route) => route.abort("failed"));
    await page.goto("/pantry");
    await expect(
      page.getByRole("button", { name: "Erneut versuchen" }),
    ).toBeVisible();
  });
});

test.describe("finding 15: offline", () => {
  test("shows exactly one offline notice and no usable write actions", async ({
    page,
    context,
  }) => {
    await register(page, uniqueEmail());
    await addIngredient(page, "Reis");
    await expect(page.getByText("Reis", { exact: true })).toBeVisible();
    await page.goto("/recipes/new");
    await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
    await addIngredient(page, "Reis");
    await page
      .getByRole("textbox", { name: "Zubereitung", exact: true })
      .fill("Kochen.");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(
      page.getByRole("heading", { name: "Reisgericht", level: 1 }),
    ).toBeVisible();
    const recipePath = new URL(page.url()).pathname;
    await nav(page).getByRole("link", { name: "Rezepte" }).click();
    await expect(page.getByRole("link", { name: "Reisgericht" })).toBeVisible();
    await nav(page).getByRole("link", { name: "Vorrat" }).click();
    await expect(page.getByText("Reis", { exact: true })).toBeVisible();

    await context.setOffline(true);
    await nav(page).getByRole("link", { name: "Rezepte" }).click();
    await nav(page).getByRole("link", { name: "Vorrat" }).click();
    await expect(offlineBadge(page)).toBeVisible();
    await expectOneNotice(page);

    await nav(page).getByRole("link", { name: "Rezepte" }).click();
    await expectOneNotice(page);

    await openInApp(page, "/recipes/new");
    await expectOneNotice(page);
    await expectNotUsable(page.getByRole("button", { name: "Speichern" }));

    await openInApp(page, `${recipePath}/edit`);
    await expectOneNotice(page);
    await expectNotUsable(page.getByRole("button", { name: "Speichern" }));

    await header(page)
      .getByRole("link", { name: "Konto", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Konto", exact: true }),
    ).toBeVisible();
    await expectOneNotice(page);
    await expectNotUsable(page.getByRole("button", { name: "Konto löschen" }));
  });
});

test.describe("finding 15: the banner follows the connection", () => {
  test("going offline and back online on the pantry updates the banner without navigation", async ({
    page,
    context,
  }) => {
    await register(page, uniqueEmail());
    await addIngredient(page, "Reis");
    const remove = page.getByRole("button", { name: "Reis entfernen" });
    await expect(remove).toBeVisible();
    await expect(offlineBadge(page)).toHaveCount(0);
    const url = page.url();

    await context.setOffline(true);
    await expect(offlineBadge(page)).toBeVisible({ timeout: 1500 });
    await expectOneNotice(page);
    await expectNotUsable(remove);
    await expectNotUsable(page.getByRole("combobox", { name: "Zutat" }));
    expect(page.url()).toBe(url);

    await context.setOffline(false);
    await expect(offlineBadge(page)).toHaveCount(0);
    await expect(remove).toBeEnabled();
    await expect(page.getByRole("combobox", { name: "Zutat" })).toBeEnabled();
    await expect(page.getByText("Reis", { exact: true })).toBeVisible();
    expect(page.url()).toBe(url);
  });

  test("after a server outage the banner goes away without a user action", async ({
    page,
  }) => {
    // The probe delay grows up to 30 s.
    test.setTimeout(90_000);
    await register(page, uniqueEmail());
    await addIngredient(page, "Reis");
    const remove = page.getByRole("button", { name: "Reis entfernen" });
    await expect(remove).toBeEnabled();

    // The server is gone while the browser stays online.
    await page.route("**/api/**", (route) => route.abort("failed"));
    await nav(page).getByRole("link", { name: "Rezepte" }).click();
    await nav(page).getByRole("link", { name: "Vorrat" }).click();
    await expect(offlineBadge(page)).toBeVisible();
    await expectNotUsable(remove);
    const url = page.url();

    // The server is back; from here on the user does nothing.
    await page.unroute("**/api/**");
    await expect(offlineBadge(page)).toHaveCount(0, { timeout: 45_000 });
    await expect(remove).toBeEnabled();
    await expect(page.getByRole("combobox", { name: "Zutat" })).toBeEnabled();
    expect(page.url()).toBe(url);
  });
});

test.describe("finding 20: not found", () => {
  test("an unknown URL shows a not-found view with a way back, signed out too", async ({
    page,
  }) => {
    await page.goto("/does/not/exist");
    await expect(page).toHaveURL(/\/does\/not\/exist$/);
    await expect(
      page.getByRole("heading", { name: "Seite nicht gefunden" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Zum Vorrat" }),
    ).toHaveAttribute("href", "/pantry");
  });

  test("a recipe that does not exist shows a not-found view with a way back", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.goto("/recipes/999999");
    await expect(
      page.getByRole("heading", { name: "Rezept nicht gefunden" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Zum Archiv" }),
    ).toHaveAttribute("href", "/recipes");
  });
});
