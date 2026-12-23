import { expect, test, type Page, type Route } from "@playwright/test";
import {
  addIngredient,
  createRecipe,
  offlineBadge,
  openRegister,
  PASSWORD,
  pantryTick,
  reconnected,
  register,
  uniqueEmail,
} from "./helpers";

// US-30, UX review of the offline behaviour (findings P1, P4, P5) and its rework. The messages of
// failed changes above the navigation (P2, P3) are in offline-writes.spec.ts, the edit page is in
// offline-edit.spec.ts.

const NOTHING_STORED = "Offline: Hier ist noch nichts gespeichert.";
const SOMETHING_WRONG =
  "Etwas ist schiefgelaufen. Bitte versuche es später erneut.";

const API = "**/api/**";
const dropped = (route: Route) => route.abort("failed");
const badGateway = (route: Route) =>
  route.fulfill({ status: 502, body: "<html>Proxy error</html>" });

test.beforeEach(({ page }) => page.clock.install());

for (const [form, button, message] of [
  ["login", "Anmelden", "Nicht angemeldet – offline."],
  ["register", "Konto anlegen", "Konto nicht angelegt – offline."],
] as const) {
  // One form with the browser offline, the other with the server gone.
  const browserOffline = form === "login";
  test(`P1: ${form} failing (${browserOffline ? "offline" : "dropped"}) says so at the button until reconnect`, async ({
    page,
    context,
  }) => {
    // /register is reached through the navigation and is loaded lazily:
    // openRegister waits for its heading before the form is filled.
    if (form === "register") await openRegister(page);
    else await page.goto("/login");
    const email = page.getByLabel("E-Mail-Adresse");
    const address = uniqueEmail();
    await email.fill(address);
    await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
    const submit = page.getByRole("button", { name: button, exact: true });
    if (browserOffline) await context.setOffline(true);
    else await page.route(API, dropped);

    await submit.click();

    const alert = page.getByRole("alert");
    await expect(alert).toHaveText([message]);
    await expect(alert).toBeInViewport({ ratio: 1 });
    const alertBox = (await alert.boundingBox())!;
    const buttonBox = (await submit.boundingBox())!;
    const gap = Math.max(
      alertBox.y - (buttonBox.y + buttonBox.height),
      buttonBox.y - (alertBox.y + alertBox.height),
    );
    expect(gap).toBeLessThanOrEqual(48);
    await expect(email).toHaveValue(address);

    if (browserOffline) await context.setOffline(false);
    else await page.unroute(API, dropped);
    await reconnected(page);
    await expect(alert).toHaveCount(0);
  });
}

test("P4: the undo offer survives 15 s of browser offline before it is tapped", async ({
  page,
  context,
}) => {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await pantryTick(page, "Reis").click();
  const undo = page.getByRole("button", { name: "Rückgängig" });
  await expect(undo).toBeVisible();

  await context.setOffline(true);
  await page.clock.fastForward(15_000);
  await context.setOffline(false);
  await expect(offlineBadge(page)).toHaveCount(0);

  await undo.click({ timeout: 3000 });
  await expect(pantryTick(page, "Reis")).toBeChecked();
  await expect(
    page
      .getByRole("group", { name: "Zutaten im Vorrat" })
      .getByRole("listitem"),
  ).toHaveText([/Reis/]);
});

/** Creates a pantry item and a recipe; from the next page load on there is no local copy. */
async function dataWithoutCopy(page: Page) {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(pantryTick(page, "Reis")).toBeChecked();
  const detail = await createRecipe(page, "Reisgericht", ["Reis"]);
  await page.addInitScript(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("jausi.offline.")) localStorage.removeItem(key);
    }
  });
  return { pantry: "/pantry", recipes: "/recipes", "recipe detail": detail };
}

for (const place of ["pantry", "recipes", "recipe detail"] as const) {
  test(`P5: a cold start of the ${place} without a local copy says that nothing is stored; reconnect or retry loads it`, async ({
    page,
  }) => {
    const path = (await dataWithoutCopy(page))[place];
    const main = page.getByRole("main");
    const notice = main.getByText(NOTHING_STORED);
    const retry = main.getByRole("button", { name: "Erneut versuchen" });

    // The server is gone: loaded by itself once it is back.
    await page.route(API, dropped);
    await page.goto(path);
    await expect(notice).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByText(/Noch keine/)).toHaveCount(0);
    await page.unroute(API, dropped);
    await reconnected(page);
    await expect(main.getByText(/Reis/).first()).toBeVisible();
    await expect(notice).toHaveCount(0);

    // A proxy answers in its place: loaded by the button.
    await page.route(API, badGateway);
    await page.goto(path);
    await expect(notice).toBeVisible();
    await expect(page.getByText(SOMETHING_WRONG)).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(retry).toBeVisible();
    await page.unroute(API, badGateway);
    await retry.click();
    await expect(main.getByText(/Reis/).first()).toBeVisible();
    await expect(notice).toHaveCount(0);
    await expect(retry).toHaveCount(0);
  });
}

test("rework: a cold start of pantry, recipes and recipe detail with HTTP 500 keeps the generic error", async ({
  page,
}) => {
  const paths = await dataWithoutCopy(page);
  await page.route(API, (route) =>
    route.fulfill({ status: 500, body: "<html>Server error</html>" }),
  );

  for (const path of Object.values(paths)) {
    await page.goto(path);
    await expect(page.getByRole("alert"), path).toHaveText([SOMETHING_WRONG]);
    await expect(page.getByText(NOTHING_STORED), path).toHaveCount(0);
  }
});
