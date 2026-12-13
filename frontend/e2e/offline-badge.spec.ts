import { expect, test, type Page } from "@playwright/test";
import {
  accountMenuButton,
  addIngredient,
  openAccountPage,
  offlineBadge,
  offlinePopover,
  PASSWORD,
  register,
  uniqueEmail,
} from "./helpers";

// US-30: the compact offline badge in the header (UX findings B6, B7, B9).

const EXPLANATION =
  "Offline heißt: keine Verbindung zum Server. Du kannst alles lesen, aber nichts ändern.";
const REASON = "Offline: Speichern ist gerade nicht möglich.";
const ACCOUNT_REASON =
  "Offline: Avatar ändern und Konto löschen sind gerade nicht möglich.";
/** The date format of the former headline, e.g. "Stand: 03.12.2026, 08:15". */
const COPY_DATE = /Stand: \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/;

function mainNav(page: Page) {
  return page.getByRole("navigation", { name: "Hauptnavigation" });
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

/** Registers and leaves a pantry with one ingredient, loaded once so a local copy exists. */
async function pantryWithReis(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(page.getByText("Reis", { exact: true })).toBeVisible();
  await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
  await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
  await expect(page.getByText("Reis", { exact: true })).toBeVisible();
}

test("the header badge shows 'Offline' and a lock and is a large enough button", async ({
  page,
  context,
}) => {
  await pantryWithReis(page);
  await expect(offlineBadge(page)).toHaveCount(0);

  await context.setOffline(true);

  const badge = offlineBadge(page);
  // Below 480 px (default 360 px) the badge reads "Offline" next to the lock (#165).
  await expect(badge).toHaveText("Offline");
  await expect(badge.locator("svg")).toBeVisible();
  await expect(badge).toHaveAttribute("aria-expanded", "false");
  const box = (await badge.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
  await expect(
    page.getByRole("status").filter({
      has: page.getByRole("button", {
        name: "Offline – nur lesen. Erklärung anzeigen",
      }),
    }),
  ).toHaveCount(1);
  await expect(offlinePopover(page).getByText(EXPLANATION)).toBeHidden();
});

test("tapping the badge explains read-only and the date of the copy; Escape and a tap outside close", async ({
  page,
  context,
}) => {
  await pantryWithReis(page);
  await context.setOffline(true);
  await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
  await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
  const badge = offlineBadge(page);
  const explanation = offlinePopover(page).getByText(EXPLANATION);
  await expect(page.getByText(COPY_DATE)).toBeHidden();

  await badge.click();
  await expect(badge).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByText("Offline – nur lesen", { exact: true }),
  ).toBeVisible();
  await expect(explanation).toBeVisible();
  await expect(page.getByText(COPY_DATE)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(explanation).toBeHidden();
  await expect(badge).toHaveAttribute("aria-expanded", "false");

  await badge.click();
  await expect(explanation).toBeVisible();
  await page
    .getByRole("heading", { name: "Vorrat", level: 1 })
    .click({ position: { x: 1, y: 1 } });
  await expect(explanation).toBeHidden();
  await expect(badge).toHaveAttribute("aria-expanded", "false");
});

test("without a local copy the explanation names no date", async ({
  page,
  context,
}) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  await context.setOffline(true);

  await offlineBadge(page).click();

  await expect(offlinePopover(page).getByText(EXPLANATION)).toBeVisible();
  await expect(page.getByText(/Stand:/)).toHaveCount(0);
});

for (const signedIn of [true, false]) {
  test(`at 320 px the badge shows 'Offline' and the lock without horizontal scrolling, ${signedIn ? "signed in" : "signed out"}`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    if (signedIn) await pantryWithReis(page);
    else {
      await page.goto("/login");
      await expect(
        page.getByRole("heading", { name: "Anmelden" }),
      ).toBeVisible();
    }

    await context.setOffline(true);

    await expect(offlineBadge(page)).toHaveText("Offline");
    await expect(offlineBadge(page).getByText("Offline")).toBeInViewport({
      ratio: 1,
    });
    await expect(offlineBadge(page).locator("svg")).toBeInViewport({
      ratio: 1,
    });
    await expectNoHorizontalScroll(page);
    await offlineBadge(page).click();
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeInViewport({
      ratio: 1,
    });
    await expectNoHorizontalScroll(page);
  });
}

test("B6: the badge stays visible when the page is scrolled", async ({
  page,
  context,
}) => {
  await pantryWithReis(page);
  await page.setViewportSize({ width: 360, height: 200 });
  await context.setOffline(true);
  await expect(offlineBadge(page)).toBeVisible();

  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(80);

  await expect(offlineBadge(page)).toBeInViewport({ ratio: 1 });
});

test("greyed-out save and delete buttons say why", async ({
  page,
  context,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  const save = page.getByRole("button", { name: "Speichern" });
  await expect(page.getByText(REASON)).toHaveCount(0);

  await context.setOffline(true);
  await expect(save).toBeDisabled();
  await expect(save).toHaveAccessibleDescription(REASON);
  await expect(page.getByText(REASON)).toBeVisible();

  await context.setOffline(false);
  await expect(save).toBeEnabled();
  await expect(page.getByText(REASON)).toHaveCount(0);
  await save.click();
  await expect(
    page.getByRole("heading", { name: "Reisgericht", level: 1 }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Zutaten bearbeiten" }).click();
  await expect(save).toBeEnabled();
  await context.setOffline(true);
  await expect(save).toBeDisabled();
  await expect(save).toHaveAccessibleDescription(REASON);
  await context.setOffline(false);
  await expect(save).toBeEnabled();

  await page.getByRole("link", { name: "Abbrechen" }).click();
  await openAccountPage(page);
  const remove = page.getByRole("button", {
    name: "Konto löschen …",
    exact: true,
  });
  await expect(remove).toBeEnabled();
  await context.setOffline(true);
  await expect(remove).toBeDisabled();
  // The account page has its own offline note since #173.
  await expect(remove).toHaveAccessibleDescription(ACCOUNT_REASON);
  await expect(page.getByText(ACCOUNT_REASON)).toBeVisible();
});

test("after reconnecting 'Wieder verbunden' shows for about 4 s without moving the focus", async ({
  page,
  context,
}) => {
  await pantryWithReis(page);
  const message = page
    .getByRole("status")
    .filter({ hasText: "Wieder verbunden" });
  await expect(message).toHaveCount(0);
  await context.setOffline(true);
  await expect(offlineBadge(page)).toBeVisible();
  const account = accountMenuButton(page);
  await account.focus();

  await context.setOffline(false);

  await expect(message).toBeVisible();
  await expect(offlineBadge(page)).toHaveCount(0);
  await expect(account).toBeFocused();
  // Still there well before the 4 s are over, gone shortly after them.
  await page.waitForTimeout(2500);
  await expect(message).toBeVisible();
  await expect(message).toHaveCount(0, { timeout: 4000 });
});

const MESSAGES = {
  add: "Nicht hinzugefügt – offline.",
  remove: "Nicht gelöscht – offline.",
  save: "Nicht gespeichert – offline.",
};

for (const [label, fail] of [
  ["HTTP 502", { status: 502, body: "<html>Bad Gateway</html>" }],
  ["a dropped connection", null],
] as const) {
  for (const action of ["add", "remove", "save"] as const) {
    test(`B7: ${label} on ${action} shows the badge and one short message`, async ({
      page,
    }) => {
      await pantryWithReis(page);
      if (action === "save") {
        await page.goto("/recipes/new");
        await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
        await addIngredient(page, "Reis");
        await page
          .getByRole("textbox", { name: "Zubereitung", exact: true })
          .fill("Kochen.");
      }
      const input = page.getByRole("combobox", { name: "Zutat" });
      if (action === "add") {
        await input.fill("Tomate");
        await page
          .getByRole("option", { name: "Tomate", exact: true })
          .waitFor();
      }
      await page.route("**/api/**", (route) =>
        fail ? route.fulfill(fail) : route.abort("failed"),
      );

      if (action === "add") await input.press("Enter");
      else if (action === "remove")
        await page.getByRole("button", { name: "Reis entfernen" }).click();
      else await page.getByRole("button", { name: "Speichern" }).click();

      await expect(offlineBadge(page)).toBeVisible();
      await expect(page.getByText(/Etwas ist schiefgelaufen/)).toHaveCount(0);
      await expect(page.getByRole("alert")).toHaveText([MESSAGES[action]]);
      // The badge is the only place that says just "Offline" (360 px, #165).
      await expect(
        page.getByText("Offline", { exact: true }).filter({ visible: true }),
      ).toHaveCount(1);
    });
  }
}

test("B9: the network error of the login form goes away on reconnect", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse").fill(uniqueEmail());
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await page.route("**/api/**", (route) => route.abort("failed"));
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(offlineBadge(page)).toBeVisible();

  await page.unroute("**/api/**");
  await expect(offlineBadge(page)).toHaveCount(0, { timeout: 20_000 });

  await expect(page.getByRole("alert")).toHaveCount(0);
});
