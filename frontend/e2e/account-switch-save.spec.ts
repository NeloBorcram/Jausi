import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import {
  addIngredient,
  offlineBadge,
  register,
  uniqueEmail,
  openEditPage,
} from "./helpers";

// Another account signs in on the same browser while a recipe form with input stays open,
// without any 401 before: saving must not store the input in that account.

async function fillForm(page: Page, name: string): Promise<void> {
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await addIngredient(page, "Ei");
  await page.getByLabel("Menge für Ei").fill("2");
  await page.getByLabel("Einheit für Ei").fill("Stück");
}

async function openCreateForm(page: Page): Promise<string> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await fillForm(page, "Omelett");
  return "Omelett";
}

async function openChangedEditForm(page: Page): Promise<string> {
  await openCreateForm(page);
  await page.getByRole("button", { name: "Speichern" }).click();
  await openEditPage(page);
  await expect(page).toHaveURL(/\/recipes\/\d+\/edit$/);
  await page.getByLabel("Name", { exact: true }).fill("Bauernomelett");
  return "Bauernomelett";
}

/**
 * Registers another account elsewhere and puts its cookies into this browser, as a sign-in
 * there does. Works while the tab is offline, and the tab itself gets no event from it.
 * Returns the other account's own context to read what it has stored.
 */
async function switchAccount(
  page: Page,
  browser: Browser,
): Promise<BrowserContext> {
  const other = await browser.newContext();
  await register(await other.newPage(), uniqueEmail());
  await page.context().clearCookies();
  await page.context().addCookies(await other.cookies());
  return other;
}

async function saveAndExpectNothingStored(
  page: Page,
  other: BrowserContext,
  formUrl: string,
  name: string,
): Promise<void> {
  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(
    page.getByRole("alert").filter({
      hasText:
        "Nicht gespeichert: Inzwischen ist ein anderes Konto angemeldet.",
    }),
  ).toBeVisible();
  await expect(page).toHaveURL(formUrl);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(name);
  await expect(
    page.getByRole("textbox", { name: "Zubereitung", exact: true }),
  ).toHaveValue("Alles in die Pfanne.");
  await expect(page.getByLabel("Menge für Ei")).toHaveValue("2");
  await expect(page.getByLabel("Einheit für Ei")).toHaveValue("Stück");
  const stored = await other.request.get("/api/recipes");
  expect(stored.status()).toBe(200);
  expect(await stored.json(), "recipes of the other account").toEqual([]);
}

for (const [label, open] of [
  ["create", openCreateForm],
  ["edit", openChangedEditForm],
] as const) {
  test(`${label}: another account signed in while the tab was idle gets nothing`, async ({
    page,
    browser,
  }) => {
    const name = await open(page);
    const formUrl = page.url();
    const other = await switchAccount(page, browser);

    await saveAndExpectNothingStored(page, other, formUrl, name);
    await other.close();
  });

  test(`${label}: another account signed in while the tab was offline gets nothing`, async ({
    page,
    browser,
  }) => {
    const name = await open(page);
    const formUrl = page.url();
    await page.context().setOffline(true);
    await expect(offlineBadge(page)).toBeVisible();
    const other = await switchAccount(page, browser);
    await page.context().setOffline(false);
    await expect(offlineBadge(page)).toHaveCount(0);

    await saveAndExpectNothingStored(page, other, formUrl, name);
    await other.close();
  });
}
