import { expect, test, type Page } from "@playwright/test";
import {
  createRecipe,
  mainNav,
  offlineBadge,
  PASSWORD,
  register,
  uniqueEmail,
  openEditPage,
  xsrf,
  waitForServiceWorker,
} from "./helpers";

// #171: after registration, login and on app start the copy of archive and pantry is written in
// the background, without the user opening either page; a changed recipe goes into it at once.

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

/** The copies of archive and pantry hold the data made through the API. */
async function waitForCopy(page: Page): Promise<void> {
  const session = await page.request.get("/api/session");
  expect(session.ok()).toBe(true);
  const { accountId } = (await session.json()) as { accountId: string };
  expect(accountId).toMatch(/^[1-9][0-9]{0,18}$/);
  for (const [key, name] of [
    ["jausi.offline.v2.recipes", "Tomatenreis"],
    ["jausi.offline.v2.pantry", "Tomate"],
  ] as const) {
    await expect
      .poll(() => page.evaluate((k) => localStorage.getItem(k), key), {
        timeout: 10_000,
      })
      .toContain(name);
    const copy = await page.evaluate((k) => {
      const raw = localStorage.getItem(k);
      return raw
        ? (JSON.parse(raw) as { accountId?: unknown }).accountId
        : null;
    }, key);
    expect(copy).toBe(accountId);
  }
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

test("#171: after registration, login and on app start the copy is loaded and readable offline without opening archive or pantry", async ({
  page,
  context,
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await expect
    .poll(
      () =>
        page.evaluate(() => localStorage.getItem("jausi.offline.v2.recipes")),
      { timeout: 10_000 },
    )
    .not.toBeNull();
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
  await waitForCopy(page);

  await waitForServiceWorker(page);
  await page.evaluate(() => {
    localStorage.removeItem("jausi.offline.v2.recipes");
    localStorage.removeItem("jausi.offline.v2.pantry");
  });
  // Full reload = app start; the session cookie is still valid.
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account/);
  await waitForCopy(page);

  await context.setOffline(true);
  await expectReadableOffline(page);
});

/** Names of the recipes in the local copy, sorted. */
function copiedRecipes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const raw =
      localStorage.getItem("jausi.offline.v2.recipes") ?? '{"data":[]}';
    const { data } = JSON.parse(raw) as { data: { name: string }[] };
    return data.map(({ name }) => name).sort();
  });
}

test("#171: a created, a renamed and a deleted recipe are up to date in the copy at once", async ({
  page,
  context,
}) => {
  // The archive is opened once online, so an (old) copy exists.
  await register(page, uniqueEmail());
  await createRecipeThroughApi(page, "Eierreis");
  await page.goto("/recipes");
  await expect(page.getByRole("link", { name: "Eierreis" })).toBeVisible();
  await waitForServiceWorker(page);

  await createRecipe(page, "Tomatenreis", ["Reis"]);
  await expect
    .poll(() => copiedRecipes(page))
    .toEqual(["Eierreis", "Tomatenreis"]);

  await openEditPage(page);
  await page
    .getByLabel("Name", { exact: true })
    .fill("Tomatenreis mit Kräutern");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis mit Kräutern", level: 1 }),
  ).toBeVisible();
  await expect
    .poll(() => copiedRecipes(page))
    .toEqual(["Eierreis", "Tomatenreis mit Kräutern"]);

  await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
  await page.getByRole("link", { name: "Eierreis" }).click();
  await page.getByRole("button", { name: "Löschen" }).click();
  await page.getByRole("button", { name: "Ja, löschen" }).click();
  await expect(page).toHaveURL(/\/recipes$/);
  await expect
    .poll(() => copiedRecipes(page))
    .toEqual(["Tomatenreis mit Kräutern"]);

  await context.setOffline(true);
  await page.goto("/recipes");
  await expect(offlineBadge(page)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Tomatenreis mit Kräutern" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Tomatenreis", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Eierreis" })).toHaveCount(0);
});
