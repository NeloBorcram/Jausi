import { expect, test, type Page, type Route } from "@playwright/test";
import {
  addIngredient,
  offlineBadge,
  openAccountPage,
  startAccountDeletion,
  PASSWORD,
  register,
  uniqueEmail,
  openEditPage,
  mainNav,
  useUp,
  reconnected,
} from "./helpers";

// US-30: a failed write leaves a message at the place of the action. It stays after the
// reconnect, until the next attempt or a page change.

const NOT_SAVED = "Nicht gespeichert – offline.";
const NOT_ADDED = "Nicht hinzugefügt – offline.";
const NOT_DELETED = "Nicht gelöscht – offline.";
const NOT_RESTORED = "Nicht wiederhergestellt – offline.";

// The waits for probes and timers are skipped, not sat out.
test.beforeEach(({ page }) => page.clock.install());

type Failure = (route: Route) => Promise<void>;
/** The request never reaches the server. */
const dropped: Failure = (route) => route.abort("failed");
const timedOut: Failure = (route) => route.abort("timedout");
const proxy =
  (status: number): Failure =>
  (route) =>
    route.fulfill({ status, body: "<html>Proxy error</html>" });
/** The server carries the request out, but the answer is lost. */
const answerLost: Failure = async (route) => {
  await route.fetch();
  await route.abort("failed");
};

/** Fails every request with this method; other requests, and so the recheck, still work. */
async function failWrites(
  page: Page,
  method: "PUT" | "POST" | "DELETE",
  failure: Failure,
): Promise<() => Promise<void>> {
  const handler = (route: Route) =>
    route.request().method() === method ? failure(route) : route.fallback();
  await page.route("**/api/**", handler);
  return () => page.unroute("**/api/**", handler);
}

async function expectMessage(page: Page, text: string): Promise<void> {
  await expect(page.getByRole("alert")).toHaveText([text]);
  await expect(page.getByRole("alert")).toBeInViewport();
}

function pantryRows(page: Page) {
  return page
    .getByRole("group", { name: "Zutaten im Vorrat" })
    .getByRole("listitem");
}

const field = (page: Page) => page.getByRole("combobox", { name: "Zutat" });
const removeReis = (page: Page) =>
  page.getByRole("button", { name: "Reis entfernen" });
const undo = (page: Page) => page.getByRole("button", { name: "Rückgängig" });

/** Reis is used up, so its row has the remove button. */
async function pantryWithReis(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await useUp(page, ["Reis"]);
  await expect(pantryRows(page)).toHaveText([/Reis/]);
}

async function typeTomate(page: Page): Promise<void> {
  await field(page).fill("Tomate");
  await page.getByRole("option", { name: "Tomate", exact: true }).waitFor();
  await field(page).press("Enter");
}

async function fillRecipe(page: Page): Promise<void> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
}

const save = (page: Page) => page.getByRole("button", { name: "Speichern" });
const recipeHeading = (page: Page, name = "Reisgericht") =>
  page.getByRole("heading", { name, level: 1 });

/** Registers, saves a recipe and returns its path. */
async function savedRecipe(page: Page): Promise<string> {
  await register(page, uniqueEmail());
  await fillRecipe(page);
  await save(page).click();
  await expect(recipeHeading(page)).toBeVisible();
  return new URL(page.url()).pathname;
}

async function askDeleteRecipe(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Löschen", exact: true }).click();
  await page.getByRole("button", { name: "Ja, löschen" }).click();
}

for (const [label, failure] of [
  ["a dropped connection", dropped],
  ["a timeout", timedOut],
  ["HTTP 502", proxy(502)],
  ["HTTP 503", proxy(503)],
  ["HTTP 504", proxy(504)],
] as const) {
  test(`adding to the pantry with ${label}: message and input stay, a retry clears it`, async ({
    page,
  }) => {
    await pantryWithReis(page);
    const restore = await failWrites(page, "PUT", failure);

    await typeTomate(page);

    await expectMessage(page, NOT_ADDED);
    await expect(offlineBadge(page)).toBeVisible();
    await restore();
    await reconnected(page);
    await expectMessage(page, NOT_ADDED);
    await expect(field(page)).toHaveValue("Tomate");

    await field(page).fill("Tomate");
    await page.getByRole("option", { name: "Tomate", exact: true }).waitFor();
    await field(page).press("Enter");
    await expect(pantryRows(page)).toHaveText([/Reis/, /Tomate/]);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}

test("the message has no timer: it outlasts 'Wieder verbunden' and goes with a page change", async ({
  page,
}) => {
  await pantryWithReis(page);
  const restore = await failWrites(page, "DELETE", dropped);
  await removeReis(page).click();
  await expectMessage(page, NOT_DELETED);
  await restore();
  await reconnected(page);
  const welcome = page
    .getByRole("status")
    .filter({ hasText: "Wieder verbunden" });
  await expect(welcome).toBeVisible();
  await page.clock.fastForward(5000);
  await expect(welcome).toHaveCount(0);
  await expectMessage(page, NOT_DELETED);
  await expect(pantryRows(page)).toHaveText([/Reis/]);

  await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
  await expect(pantryRows(page)).toHaveText([/Reis/]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("removing from the pantry: a retry clears the message", async ({
  page,
}) => {
  await pantryWithReis(page);
  const restore = await failWrites(page, "DELETE", proxy(502));
  await removeReis(page).click();
  await expectMessage(page, NOT_DELETED);
  await restore();
  await reconnected(page);

  await removeReis(page).click();

  await expect(pantryRows(page)).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a failed undo keeps the offer so it can be tapped again", async ({
  page,
}) => {
  await pantryWithReis(page);
  await removeReis(page).click();
  await expect(undo(page)).toBeVisible();
  const restore = await failWrites(page, "PUT", dropped);

  await undo(page).click();

  await expectMessage(page, NOT_RESTORED);
  // Stay offline, so the recheck fails too, for longer than the usual undo window of 5 s.
  const down = (route: Route) => route.abort("failed");
  await page.route("**/api/**", down);
  // The probe that starts now must have failed before the server comes back.
  const probe = page.waitForEvent("requestfailed");
  await page.clock.fastForward(6000);
  await probe;
  await page.unroute("**/api/**", down);
  await restore();
  await reconnected(page);
  await expectMessage(page, NOT_RESTORED);
  await undo(page).click();
  await expect(pantryRows(page)).toHaveText([/Reis/]);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(undo(page)).toHaveCount(0);
});

test("a lost answer to adding: the reload shows the item and clears the message", async ({
  page,
}) => {
  await pantryWithReis(page);
  await failWrites(page, "PUT", answerLost);
  await typeTomate(page);
  await expectMessage(page, NOT_ADDED);

  await reconnected(page);

  await expect(pantryRows(page)).toHaveText([/Reis/, /Tomate/]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a lost answer to removing: the reload drops the item and clears the message", async ({
  page,
}) => {
  await pantryWithReis(page);
  await failWrites(page, "DELETE", answerLost);
  await removeReis(page).click();
  await expectMessage(page, NOT_DELETED);

  await reconnected(page);

  await expect(pantryRows(page)).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a lost answer to undo: the reload shows the item and clears message and offer", async ({
  page,
}) => {
  await pantryWithReis(page);
  await removeReis(page).click();
  await expect(undo(page)).toBeVisible();
  await failWrites(page, "PUT", answerLost);
  await undo(page).click();
  await expectMessage(page, NOT_RESTORED);

  await reconnected(page);

  await expect(pantryRows(page)).toHaveText([/Reis/]);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(undo(page)).toHaveCount(0);
});

test("creating a recipe: message and input stay, a retry saves", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await fillRecipe(page);
  const restore = await failWrites(page, "POST", dropped);

  await save(page).click();

  await expectMessage(page, NOT_SAVED);
  await restore();
  await reconnected(page);
  await expectMessage(page, NOT_SAVED);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Reisgericht",
  );
  await expect(
    page.getByRole("textbox", { name: "Zubereitung", exact: true }),
  ).toHaveValue("Kochen.");
  await save(page).click();
  await expect(recipeHeading(page)).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("editing a recipe: message and input stay, a retry saves", async ({
  page,
}) => {
  await savedRecipe(page);
  await openEditPage(page);
  await page.getByLabel("Name", { exact: true }).fill("Reispfanne");
  const restore = await failWrites(page, "PUT", proxy(503));

  await save(page).click();

  await expectMessage(page, NOT_SAVED);
  await restore();
  await reconnected(page);
  await expectMessage(page, NOT_SAVED);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Reispfanne",
  );
  await save(page).click();
  await expect(recipeHeading(page, "Reispfanne")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("deleting a recipe: the message stays, a retry deletes", async ({
  page,
}) => {
  await savedRecipe(page);
  const restore = await failWrites(page, "DELETE", dropped);

  await askDeleteRecipe(page);

  await expectMessage(page, NOT_DELETED);
  await restore();
  await reconnected(page);
  await expectMessage(page, NOT_DELETED);
  await expect(recipeHeading(page)).toBeVisible();
  await askDeleteRecipe(page);
  await expect(page).toHaveURL(/\/recipes$/);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a lost answer to deleting a recipe: no 'Nicht gelöscht' next to 'not found'", async ({
  page,
}) => {
  await savedRecipe(page);
  await failWrites(page, "DELETE", answerLost);
  await askDeleteRecipe(page);
  await expectMessage(page, NOT_DELETED);

  await reconnected(page);

  await expect(
    page.getByRole("heading", { name: "Rezept nicht gefunden" }),
  ).toBeVisible();
  await expect(page.getByText(NOT_DELETED)).toHaveCount(0);
});

test("deleting the account: the message stays, a retry deletes", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await openAccountPage(page);
  await startAccountDeletion(page);
  await page.getByLabel("Passwort zur Bestätigung eingeben").fill(PASSWORD);
  await page.getByRole("button", { name: "Weiter" }).click();
  const confirm = page.getByRole("button", {
    name: "Ja, Konto endgültig löschen",
  });
  const restore = await failWrites(page, "DELETE", proxy(504));

  await confirm.click();

  await expectMessage(page, NOT_DELETED);
  await restore();
  await reconnected(page);
  await expectMessage(page, NOT_DELETED);
  await confirm.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

for (const [label, failure] of [
  ["a dropped connection", dropped],
  ["HTTP 502", proxy(502)],
] as const) {
  test(`the edit page whose load failed with ${label} shows the form after reconnect`, async ({
    page,
  }) => {
    const path = await savedRecipe(page);
    const handler = (route: Route) => failure(route);
    await page.route(/\/api\/recipes\/\d+$/, handler);
    const failed = page.waitForRequest(/\/api\/recipes\/\d+$/);
    // In the app, as the link on the page was: a fresh page load would only look again
    // after the 30 s background check.
    await page.evaluate((target) => {
      history.pushState({}, "", target);
      dispatchEvent(new PopStateEvent("popstate"));
    }, `${path}/edit`);
    await failed;
    await expect(page).toHaveURL(`${path}/edit`);
    // Loads stay badge-only.
    await expect(page.getByRole("alert")).toHaveCount(0);

    await page.unroute(/\/api\/recipes\/\d+$/, handler);
    await page.clock.fastForward(5000);

    await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
      "Reisgericht",
    );
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}

for (const from of ["the list", "the edit page"] as const) {
  test(`the edit page opened from ${from}: a reconnect during the first load never overwrites typed input`, async ({
    page,
  }) => {
    const path = await savedRecipe(page);
    // Every load of the recipe waits until the test lets it through.
    const held: Route[] = [];
    await page.route(/\/api\/recipes\/\d+$/, (route) => {
      held.push(route);
    });
    if (from === "the list") {
      await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
      await page.evaluate((target) => {
        history.pushState({}, "", target);
        dispatchEvent(new PopStateEvent("popstate"));
      }, `${path}/edit`);
    } else await page.goto(`${path}/edit`);
    await expect.poll(() => held.length).toBe(1);
    await page.evaluate(() => dispatchEvent(new Event("online")));
    // Time for a second load to start, if the page starts one.
    await page.waitForTimeout(500);

    await held.shift()!.continue();
    const name = page.getByLabel("Name", { exact: true });
    await expect(name).toHaveValue("Reisgericht");
    await name.fill("Reispfanne");
    for (const route of held.splice(0)) {
      const answered = page.waitForResponse(/\/api\/recipes\/\d+$/);
      await route.continue();
      await answered;
    }
    await page.waitForTimeout(500);

    await expect(name).toHaveValue("Reispfanne");
  });
}

test("after a failed add, editing the text and picking another suggestion adds only that one", async ({
  page,
}) => {
  await pantryWithReis(page);
  const restore = await failWrites(page, "PUT", dropped);
  await typeTomate(page);
  await expectMessage(page, NOT_ADDED);
  await restore();
  await reconnected(page);

  // The text is edited and ends up as before; then the next suggestion is chosen.
  await field(page).fill("Toma");
  await field(page).fill("Tomate");
  const exact = page.getByRole("option", { name: "Tomate", exact: true });
  await expect(exact).toBeVisible();
  // ArrowDown selects the first suggestion (#196), the second ArrowDown the next one.
  await field(page).press("ArrowDown");
  await expect(exact).toHaveAttribute("aria-selected", "true");
  await field(page).press("ArrowDown");
  const selected = page.getByRole("option", { selected: true });
  await expect(selected).not.toHaveText("Tomate");
  const other = (await selected.innerText()).trim();
  await field(page).press("Enter");

  await expect(pantryRows(page)).toHaveCount(2);
  await expect(pantryRows(page).filter({ hasText: other })).toHaveCount(1);
  await expect(page.getByText("Tomate", { exact: true })).toHaveCount(0);
});

for (const step of ["opening", "cancelling"] as const) {
  test(`${step} a new delete dialog clears the old 'Nicht gelöscht' message`, async ({
    page,
  }) => {
    await savedRecipe(page);
    const restore = await failWrites(page, "DELETE", dropped);
    await askDeleteRecipe(page);
    await expectMessage(page, NOT_DELETED);
    await restore();
    await reconnected(page);

    await page.getByRole("button", { name: "Löschen", exact: true }).click();
    if (step === "cancelling") {
      await page.getByRole("button", { name: "Abbrechen" }).click();
    }

    await expect(page.getByText(NOT_DELETED)).toHaveCount(0);
    await expect(recipeHeading(page)).toBeVisible();
  });
}
