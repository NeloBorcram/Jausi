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
  PASSWORD,
  register,
  uniqueEmail,
} from "./helpers";

// US-30, UX review of the offline behaviour (findings P1 to P5).

const NOT_LOGGED_IN = "Nicht angemeldet – keine Verbindung.";
const NOT_REGISTERED = "Konto nicht angelegt – keine Verbindung.";
const NOT_SAVED = "Nicht gespeichert – keine Verbindung.";
const NOT_DELETED = "Nicht gelöscht – keine Verbindung.";
const NOTHING_STORED = "Keine Verbindung. Hier ist noch nichts gespeichert.";

const API = "**/api/**";
const dropped = (route: Route) => route.abort("failed");
const badGateway = (route: Route) =>
  route.fulfill({ status: 502, body: "<html>Bad Gateway</html>" });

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
      // /register is reached through the navigation (see helpers.openRegister).
      await page.goto("/login");
      if (path === "/register") {
        await mainNav(page)
          .getByRole("link", { name: "Konto anlegen" })
          .click();
      }
      const email = page.getByLabel("E-Mail-Adresse");
      const address = uniqueEmail();
      await email.fill(address);
      await page.getByLabel("Passwort").fill(PASSWORD);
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
      await page.getByLabel("Zubereitung").fill("Kochen.");
      const save = page.getByRole("button", { name: "Speichern" });
      if (mode === "edit") {
        await save.click();
        await page.getByRole("link", { name: "Bearbeiten" }).click();
        await page.getByLabel("Zubereitung").fill("Lange kochen.");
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

for (const place of ["pantry", "recipes", "recipe detail"] as const) {
  test(`P5: a cold start of the ${place} without a local copy says that nothing is stored`, async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await addIngredient(page, "Reis");
    await page.goto("/recipes/new");
    await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
    await addIngredient(page, "Reis");
    await page.getByLabel("Zubereitung").fill("Kochen.");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(
      page.getByRole("heading", { name: "Reisgericht", level: 1 }),
    ).toBeVisible();
    const path = {
      pantry: "/pantry",
      recipes: "/recipes",
      "recipe detail": new URL(page.url()).pathname,
    }[place];

    await page.route(API, dropped);
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("jausi.offline.")) localStorage.removeItem(key);
      }
    });
    await page.goto(path);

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
