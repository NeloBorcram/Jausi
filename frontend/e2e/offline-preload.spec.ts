import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  offlineBadge,
  PASSWORD,
  register,
  uniqueEmail,
} from "./helpers";

// #171: after login the copy of archive and pantry is written in the background,
// without the user opening the archive or the pantry first.

async function xsrf(page: Page): Promise<Record<string, string>> {
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "XSRF-TOKEN",
  );
  return cookie ? { "X-XSRF-TOKEN": decodeURIComponent(cookie.value) } : {};
}

async function ingredientId(page: Page, name: string): Promise<number> {
  const response = await page.request.get(
    `/api/ingredients?search=${encodeURIComponent(name)}`,
  );
  expect(response.ok()).toBe(true);
  const list = (await response.json()) as { id: number; name: string }[];
  const match = list.find((i) => i.name === name);
  expect(match, `ingredient ${name} in catalog`).toBeDefined();
  return match!.id;
}

async function createRecipeThroughApi(page: Page, name: string): Promise<void> {
  const reis = await ingredientId(page, "Reis");
  const post = await page.request.post("/api/recipes", {
    headers: await xsrf(page),
    data: {
      name,
      ingredients: [{ ingredientId: reis }],
      instructions: "Kochen.",
    },
  });
  expect(post.ok(), `POST /recipes ${name}`).toBe(true);
}

/** Creates pantry and recipe through the API only, so no page writes the copy. */
async function fillThroughApi(page: Page): Promise<void> {
  const reis = await ingredientId(page, "Reis");
  const tomate = await ingredientId(page, "Tomate");
  for (const id of [reis, tomate]) {
    const put = await page.request.put(`/api/pantry/${id}`, {
      headers: await xsrf(page),
    });
    expect(put.ok(), `PUT /pantry/${id}`).toBe(true);
  }
  const post = await page.request.post("/api/recipes", {
    headers: await xsrf(page),
    data: {
      name: "Tomatenreis",
      ingredients: [{ ingredientId: reis }, { ingredientId: tomate }],
      instructions: "Kochen.",
    },
  });
  expect(post.ok(), "POST /recipes").toBe(true);
}

async function waitForServiceWorker(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (await page.evaluate(() => navigator.serviceWorker.controller === null)) {
    await page.reload();
  }
  await expect
    .poll(() =>
      page.evaluate(() => navigator.serviceWorker.controller !== null),
    )
    .toBe(true);
}

test("#171: archive, recipe detail and pantry are readable offline without opening them after login", async ({
  page,
  context,
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await fillThroughApi(page);

  // Sign out (removes any copy) and sign in again straight to the account page.
  await page.goto("/account");
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/login?returnTo=%2Faccount");
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/account/);
  await waitForServiceWorker(page);

  // The background preload is not visible; wait until it has had a chance to finish.
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            localStorage.getItem("jausi.offline.recipes") !== null &&
            localStorage.getItem("jausi.offline.pantry") !== null,
        ),
      { timeout: 10_000 },
    )
    .toBe(true);

  await context.setOffline(true);

  await page.goto("/recipes");
  await expect(offlineBadge(page)).toBeVisible();
  await page.getByRole("link", { name: "Tomatenreis" }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText("Kochen.")).toBeVisible();

  await page.goto("/pantry");
  const pantry = page.getByRole("group", { name: "Zutaten im Vorrat" });
  await expect(pantry.getByRole("listitem")).toHaveText([/Reis/, /Tomate/]);
});

async function waitForCopy(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            localStorage.getItem("jausi.offline.recipes") !== null &&
            localStorage.getItem("jausi.offline.pantry") !== null,
        ),
      { timeout: 10_000 },
    )
    .toBe(true);
}

async function expectReadableOffline(page: Page): Promise<void> {
  await page.goto("/recipes");
  await expect(offlineBadge(page)).toBeVisible();
  await page.getByRole("link", { name: "Tomatenreis" }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText("Kochen.")).toBeVisible();
  await page.goto("/pantry");
  const pantry = page.getByRole("group", { name: "Zutaten im Vorrat" });
  await expect(pantry.getByRole("listitem")).toHaveText([/Reis/, /Tomate/]);
}

test("#171: on app start with a valid session the copy is loaded without opening archive or pantry", async ({
  page,
  context,
}) => {
  await register(page, uniqueEmail());
  await fillThroughApi(page);
  await page.goto("/account");
  await waitForServiceWorker(page);
  await page.evaluate(() => {
    localStorage.removeItem("jausi.offline.recipes");
    localStorage.removeItem("jausi.offline.pantry");
  });

  // Full reload = app start; the session cookie is still valid.
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account/);
  await waitForCopy(page);

  await context.setOffline(true);
  await expectReadableOffline(page);
});

/** Registers and opens the archive once online, so an (old) copy exists. */
async function prepareWithCopy(page: Page, names: string[]): Promise<void> {
  await register(page, uniqueEmail());
  for (const name of names) await createRecipeThroughApi(page, name);
  await page.goto("/recipes");
  for (const name of names)
    await expect(page.getByRole("link", { name })).toBeVisible();
  await waitForServiceWorker(page);
}

test("#171: a recipe created in the form is in the copy without reopening the archive", async ({
  page,
  context,
}) => {
  await prepareWithCopy(page, ["Eierreis"]);

  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Tomatenreis");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
  ).toBeVisible();

  await context.setOffline(true);
  await page.goto("/recipes");
  await expect(offlineBadge(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Tomatenreis" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Eierreis" })).toBeVisible();
});

test("#171: an edited recipe name is in the copy without reopening the archive", async ({
  page,
  context,
}) => {
  await prepareWithCopy(page, ["Tomatenreis"]);

  await page.getByRole("link", { name: "Tomatenreis" }).click();
  await page.getByRole("link", { name: "Zutaten bearbeiten" }).click();
  await page
    .getByLabel("Name", { exact: true })
    .fill("Tomatenreis mit Kräutern");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis mit Kräutern", level: 1 }),
  ).toBeVisible();

  await context.setOffline(true);
  await page.goto("/recipes");
  await expect(offlineBadge(page)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Tomatenreis mit Kräutern" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Tomatenreis", exact: true }),
  ).toHaveCount(0);
});

test("#171: a deleted recipe is gone from the copy", async ({
  page,
  context,
}) => {
  await prepareWithCopy(page, ["Tomatenreis", "Eierreis"]);

  await page.getByRole("link", { name: "Tomatenreis" }).click();
  await page.getByRole("button", { name: "Löschen" }).click();
  await page.getByRole("button", { name: "Ja, löschen" }).click();
  await expect(page).toHaveURL(/\/recipes$/);

  await context.setOffline(true);
  await page.goto("/recipes");
  await expect(offlineBadge(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Eierreis" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Tomatenreis" })).toHaveCount(0);
});

test("#171: after registration the copy is loaded without opening the archive", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/account");
  await expect
    .poll(
      () => page.evaluate(() => localStorage.getItem("jausi.offline.recipes")),
      { timeout: 10_000 },
    )
    .not.toBeNull();
});
