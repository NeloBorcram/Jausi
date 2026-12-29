import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  accountMenuButton,
  addIngredient,
  openAccountPage,
  PASSWORD,
  register,
  uniqueEmail,
  offlineBadge,
  pantryTick,
  reconnected,
  xsrf,
} from "./helpers";

// UX findings 1, 7, 14, 15: session state, expired-session hint, loading and retry, one offline
// banner with disabled write actions. The not-found views (finding 20): ux-nav.spec.ts for
// unknown addresses, back-button-error-states.spec.ts for recipes.

const SERVER_ERROR = { error: { code: "UNKNOWN", fields: [] } };

function nav(page: Page): Locator {
  return page.getByRole("navigation", { name: "Hauptnavigation" });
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
  await expect(accountMenuButton(page)).toBeVisible();
  expect(await links.getByRole("link", { name: "Anmelden" }).count()).toBe(0);
  expect(await links.getByRole("link", { name: "Konto anlegen" }).count()).toBe(
    0,
  );
}

test.describe("finding 1: session state", () => {
  test("a server error or an unreachable server on GET /session keeps the account navigation", async ({
    page,
  }) => {
    const email = uniqueEmail();
    await register(page, email);
    for (const problem of ["error", "unreachable"] as const) {
      await page.route("**/api/session", (route) => {
        if (route.request().method() !== "GET") return route.continue();
        return problem === "error"
          ? route.fulfill({ status: 500, json: SERVER_ERROR })
          : route.abort("failed");
      });
      await Promise.all([
        problem === "error"
          ? page.waitForResponse("**/api/session")
          : page.waitForEvent("requestfailed", (r) =>
              r.url().includes("/api/session"),
            ),
        page.reload(),
      ]);
      await expectKnownSignedInNav(page);

      await page.goto("/account");
      await expect(
        page.getByRole("heading", { name: "Konto", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("main").getByText(email)).toBeVisible();
      await page.unroute("**/api/session");
    }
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
});

test.describe("finding 7: expired session", () => {
  test("shows a hint on the login page and returns to the page after login", async ({
    page,
  }) => {
    const email = uniqueEmail();
    await register(page, email);
    // Let initial background reads finish in a fresh document. A mocked 401
    // on one of those reads would sign out the old page before navigation.
    await page.goto("/pantry");
    await page.waitForLoadState("networkidle");
    await expectKnownSignedInNav(page);
    // End the actual server session without informing this app tab, like a timeout.
    const ended = await page.request.delete("/api/session", {
      headers: await xsrf(page),
    });
    expect(ended.status()).toBe(204);
    expect((await page.request.get("/api/session")).status()).toBe(401);
    const answer = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/session" &&
        response.request().method() === "GET",
    );

    await page.goto("/recipes");
    expect((await answer).status()).toBe(401);
    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.getByText("Du wurdest abgemeldet, bitte melde dich neu an"),
    ).toBeVisible();
    const url = new URL(page.url());
    expect(url.searchParams.get("expired")).toBe("1");
    expect(url.searchParams.get("returnTo")).toBe("/recipes");

    await page.getByLabel("E-Mail-Adresse").fill(email);
    await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Anmelden" }).click();

    await expect(page).toHaveURL(/\/recipes$/);
    await expect(
      page.getByRole("heading", { name: "Rezeptarchiv" }),
    ).toBeVisible();
  });
});

test.describe("finding 14: pantry loading and retry", () => {
  test("shows a loading indicator while the pantry loads", async ({ page }) => {
    await register(page, uniqueEmail());
    let answer: () => void = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/pantry", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/pantry");
    await expect(page.getByText(/Wird geladen/)).toBeVisible();
    answer();
    await expect(page.getByText(/Wird geladen/)).toHaveCount(0);
  });

  test("a server error offers 'Erneut versuchen' and the retry shows the list; so does an unreachable server without a local copy", async ({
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

    // An unreachable server without a local copy: the same way out.
    await page.evaluate(() => localStorage.clear());
    await page.route("**/api/pantry", (route) => route.abort("failed"));
    await page.goto("/pantry");
    await expect(retry).toBeVisible();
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

    await openAccountPage(page);
    await expect(
      page.getByRole("heading", { name: "Konto", exact: true }),
    ).toBeVisible();
    await expectOneNotice(page);
    await expectNotUsable(
      page.getByRole("button", { name: "Konto löschen …", exact: true }),
    );
  });
});

test.describe("finding 15: the banner follows the connection", () => {
  test("going offline and back online on the pantry updates the banner without navigation", async ({
    page,
    context,
  }) => {
    await register(page, uniqueEmail());
    await addIngredient(page, "Reis");
    const remove = pantryTick(page, "Reis");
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
    await page.clock.install();
    await register(page, uniqueEmail());
    await addIngredient(page, "Reis");
    const remove = pantryTick(page, "Reis");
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
    await reconnected(page);
    await expect(remove).toBeEnabled();
    await expect(page.getByRole("combobox", { name: "Zutat" })).toBeEnabled();
    expect(page.url()).toBe(url);
  });
});
