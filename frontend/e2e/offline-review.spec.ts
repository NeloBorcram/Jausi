import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";
import {
  addIngredient,
  offlineBadge,
  openRegister,
  PASSWORD,
  register,
  uniqueEmail,
} from "./helpers";

// US-30, UX review of the offline behaviour (findings P1 to P5) and its rework.

const NOT_LOGGED_IN = "Nicht angemeldet – offline.";
const NOT_REGISTERED = "Konto nicht angelegt – offline.";
const NOT_SAVED = "Nicht gespeichert – offline.";
const NOT_DELETED = "Nicht gelöscht – offline.";
const NOTHING_STORED = "Offline: Hier ist noch nichts gespeichert.";
const NOT_RESTORED = "Nicht wiederhergestellt – offline.";
const SOMETHING_WRONG =
  "Etwas ist schiefgelaufen. Bitte versuche es später erneut.";

const API = "**/api/**";
const dropped = (route: Route) => route.abort("failed");
const proxy = (status: number) => (route: Route) =>
  route.fulfill({ status, body: "<html>Proxy error</html>" });
const badGateway = proxy(502);

function mainNav(page: Page) {
  return page.getByRole("navigation", { name: "Hauptnavigation" });
}

for (const [form, path, button, message] of [
  ["login", "/login", "Anmelden", NOT_LOGGED_IN],
  ["register", "/register", "Konto anlegen", NOT_REGISTERED],
] as const) {
  for (const cause of ["offline", "dropped", "HTTP 502"] as const) {
    test(`P1: ${form} failing (${cause}) says so at the button until reconnect`, async ({
      page,
      context,
    }) => {
      // /register is reached through the navigation and is loaded lazily:
      // openRegister waits for its heading before the form is filled.
      if (path === "/register") await openRegister(page);
      else await page.goto("/login");
      const email = page.getByLabel("E-Mail-Adresse");
      const address = uniqueEmail();
      await email.fill(address);
      await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
      const submit = page.getByRole("button", { name: button, exact: true });
      const handler = cause === "dropped" ? dropped : badGateway;
      if (cause === "offline") await context.setOffline(true);
      else await page.route(API, handler);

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

      if (cause === "offline") await context.setOffline(false);
      else await page.unroute(API, handler);
      await expect(offlineBadge(page)).toHaveCount(0, { timeout: 20_000 });
      await expect(alert).toHaveCount(0);
    });
  }
}

/** Scrolls so that the control sits just above the bottom navigation, as far as the page allows. */
async function placeAboveNav(page: Page, control: Locator): Promise<number> {
  const navTop = (await mainNav(page).boundingBox())!.y;
  await control.evaluate((element, bottom) => {
    scrollBy(0, element.getBoundingClientRect().bottom - bottom);
  }, navTop - 2);
  const box = (await control.boundingBox())!;
  return navTop - (box.y + box.height);
}

/** The whole message lies between the sticky header and the bottom navigation. */
async function expectInFreeArea(page: Page, message: Locator): Promise<void> {
  await expect(message).toBeVisible();
  await expect
    .poll(async () => {
      const box = (await message.boundingBox())!;
      const header = (await page.getByRole("banner").boundingBox())!;
      const nav = (await mainNav(page).boundingBox())!;
      return {
        belowHeader: box.y >= header.y + header.height - 1,
        aboveNav: box.y + box.height <= nav.y + 1,
      };
    })
    .toEqual({ belowHeader: true, aboveNav: true });
}

for (const [width, height] of [
  [360, 780],
  [320, 640],
] as const) {
  for (const mode of ["create", "edit"] as const) {
    test(`P2: a failed recipe ${mode} shows its message above the navigation at ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await register(page, uniqueEmail());
      await page.goto("/recipes/new");
      await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
      for (const name of ["Reis", "Tomate", "Ei"]) {
        await addIngredient(page, name);
      }
      await page
        .getByRole("textbox", { name: "Zubereitung", exact: true })
        .fill("Kochen.");
      const save = page.getByRole("button", { name: "Speichern" });
      if (mode === "edit") {
        await save.click();
        await page.getByRole("link", { name: "Bearbeiten" }).click();
        await page
          .getByRole("textbox", { name: "Zubereitung", exact: true })
          .fill("Lange kochen.");
      }
      await page.route(API, dropped);
      const gap = await placeAboveNav(page, save);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(20);

      await save.click();

      await expectInFreeArea(
        page,
        page.getByRole("alert").filter({ hasText: NOT_SAVED }),
      );
    });
  }
}

for (const [width, height] of [
  [320, 640],
  [640, 400],
] as const) {
  test(`P3: a failed account deletion shows its message above the navigation at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await register(page, uniqueEmail());
    await page
      .getByRole("banner")
      .getByRole("link", { name: "Konto", exact: true })
      .click();
    await page.getByRole("button", { name: "Konto löschen" }).click();
    await page
      .getByLabel("Zur Bestätigung dein Passwort eingeben")
      .fill(PASSWORD);
    await page.getByRole("button", { name: "Weiter" }).click();
    const confirm = page.getByRole("button", {
      name: "Ja, Konto endgültig löschen",
    });
    await page.route(API, dropped);
    await placeAboveNav(page, confirm);

    await confirm.click();

    await expectInFreeArea(
      page,
      page.getByRole("alert").filter({ hasText: NOT_DELETED }),
    );
  });
}

test("P4: the undo offer survives 15 s of browser offline before it is tapped", async ({
  page,
  context,
}) => {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await page.getByRole("button", { name: "Reis entfernen" }).click();
  const undo = page.getByRole("button", { name: "Rückgängig" });
  await expect(undo).toBeVisible();

  await context.setOffline(true);
  await page.waitForTimeout(15_000);
  await context.setOffline(false);
  await expect(offlineBadge(page)).toHaveCount(0);

  await undo.click({ timeout: 3000 });
  await expect(
    page
      .getByRole("group", { name: "Zutaten im Vorrat" })
      .getByRole("listitem"),
  ).toHaveText([/Reis/]);
});

type Place = "pantry" | "recipes" | "recipe detail" | "recipe edit";

/** Creates data, then opens the place with a failing API and without a local copy. */
async function coldStart(
  page: Page,
  place: Place,
  failure: (route: Route) => Promise<void>,
): Promise<void> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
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
  const detail = new URL(page.url()).pathname;
  const path = {
    pantry: "/pantry",
    recipes: "/recipes",
    "recipe detail": detail,
    "recipe edit": `${detail}/edit`,
  }[place];

  await page.route(API, failure);
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("jausi.offline.")) localStorage.removeItem(key);
    }
  });
  await page.goto(path);
}

for (const place of ["pantry", "recipes", "recipe detail"] as const) {
  test(`P5: a cold start of the ${place} without a local copy says that nothing is stored`, async ({
    page,
  }) => {
    await coldStart(page, place, dropped);

    const notice = page.getByRole("main").getByText(NOTHING_STORED);
    await expect(notice).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByText(/Noch keine/)).toHaveCount(0);

    await page.unroute(API, dropped);
    await expect(page.getByRole("main").getByText(/Reis/).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(notice).toHaveCount(0);
  });
}

test("rework: a recipe edit opened cold while offline says so, and shows the form after reconnect", async ({
  page,
}) => {
  await coldStart(page, "recipe edit", dropped);

  const notice = page.getByRole("main").getByText(NOTHING_STORED);
  await expect(notice).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Speichern" })).toHaveCount(0);

  await page.unroute(API, dropped);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Reisgericht",
    { timeout: 20_000 },
  );
  await expect(notice).toHaveCount(0);
});

for (const status of [502, 503]) {
  for (const place of ["pantry", "recipes", "recipe detail"] as const) {
    test(`rework: a cold start of the ${place} with HTTP ${status} says that nothing is stored and offers a retry`, async ({
      page,
    }) => {
      const failure = proxy(status);
      await coldStart(page, place, failure);

      const main = page.getByRole("main");
      const notice = main.getByText(NOTHING_STORED);
      await expect(notice).toBeVisible();
      await expect(page.getByText(SOMETHING_WRONG)).toHaveCount(0);
      await expect(page.getByRole("alert")).toHaveCount(0);
      const retry = main.getByRole("button", { name: "Erneut versuchen" });
      await expect(retry).toBeVisible();

      await page.unroute(API, failure);
      await retry.click();

      await expect(main.getByText(/Reis/).first()).toBeVisible();
      await expect(notice).toHaveCount(0);
      await expect(retry).toHaveCount(0);
    });
  }
}

for (const place of ["pantry", "recipes", "recipe detail"] as const) {
  test(`rework: a cold start of the ${place} with HTTP 500 keeps the generic error`, async ({
    page,
  }) => {
    await coldStart(page, place, proxy(500));

    await expect(page.getByRole("alert")).toHaveText([SOMETHING_WRONG]);
    await expect(page.getByText(NOTHING_STORED)).toHaveCount(0);
  });
}

for (const next of ["add", "removal"] as const) {
  test(`rework: the leftover message of a failed undo disappears on the next ${next}`, async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await addIngredient(page, "Reis");
    await addIngredient(page, "Ei");
    await page.getByRole("button", { name: "Reis entfernen" }).click();
    // Changes are sent one after another: the DELETE may wait for the PUT of
    // "Ei". The undo offer appears only after the DELETE succeeded.
    const undo = page.getByRole("button", { name: "Rückgängig" });
    await expect(undo).toBeVisible();
    await page.route(API, dropped);
    await undo.click();
    const message = page.getByText(NOT_RESTORED);
    await expect(message).toBeVisible();
    await page.unroute(API, dropped);
    await expect(offlineBadge(page)).toHaveCount(0, { timeout: 20_000 });
    // The undo offer runs out, the message is left over.
    await expect(page.getByRole("button", { name: "Rückgängig" })).toHaveCount(
      0,
      { timeout: 10_000 },
    );
    await expect(message).toBeVisible();

    if (next === "add") await addIngredient(page, "Tomate");
    else await page.getByRole("button", { name: "Ei entfernen" }).click();

    await expect(message).toHaveCount(0);
  });
}
