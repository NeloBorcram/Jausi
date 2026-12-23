import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type Request,
} from "@playwright/test";
import { login, register, uniqueEmail, addIngredient } from "./helpers";

// Issue #241: before a section of the recipe page is saved, the session is asked for the
// account. Another account on this browser gets nothing written; the input stays.

/** A saved recipe on its page; returns the e-mail address of the account. */
async function prepare(page: Page): Promise<string> {
  const email = uniqueEmail();
  await register(page, email);
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Paprikareis");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Reis kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Paprikareis", level: 1 }),
  ).toBeVisible();
  return email;
}

/** Counts PUTs to the recipe. */
function trackPuts(page: Page): Request[] {
  const puts: Request[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && /\/api\/recipes\/\d+$/.test(r.url()))
      puts.push(r);
  });
  return puts;
}

/** Another account signs in on this browser; the open tab gets no event from it. */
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

const OTHER_ACCOUNT =
  "Nicht gespeichert: Inzwischen ist ein anderes Konto angemeldet.";

test("another account signed in gets nothing from any section, the input stays", async ({
  page,
  browser,
}) => {
  await prepare(page);
  const puts = trackPuts(page);
  await page.getByRole("button", { name: "Rezept bearbeiten" }).click();
  const head = page.locator("[data-testid='recipe-head']");
  const name = head.getByLabel("Name", { exact: true });
  await name.fill("Reispfanne");
  await page.getByRole("button", { name: "Zubereitung bearbeiten" }).click();
  const preparation = page.locator("[data-testid='preparation-card']");
  const steps = preparation.getByRole("textbox", {
    name: "Zubereitung",
    exact: true,
  });
  await steps.fill("Reis kochen.\nSalzen.");
  const other = await switchAccount(page, browser);

  for (const card of [head, preparation]) {
    // Each save asks the server who is signed in.
    const asked = page.waitForResponse((r) => r.url().endsWith("/api/session"));
    await card.getByRole("button", { name: "Speichern" }).click();
    expect((await asked).status()).toBe(200);
    await expect(
      page.getByRole("alert").filter({ hasText: OTHER_ACCOUNT }),
    ).toBeVisible();
    await expect(name).toHaveValue("Reispfanne");
    await expect(steps).toHaveValue("Reis kochen.\nSalzen.");
  }
  expect(puts, "no PUT to the recipe").toHaveLength(0);
  const stored = await other.request.get("/api/recipes");
  expect(await stored.json(), "recipes of the other account").toEqual([]);
  await other.close();
});

test("expired session: nothing is written, the input stays; after signing in in a new tab, saving again stores it", async ({
  page,
}) => {
  const email = await prepare(page);
  const puts = trackPuts(page);
  await page.getByRole("button", { name: "Rezept bearbeiten" }).click();
  const card = page.locator("[data-testid='recipe-head']");
  await card.getByLabel("Name", { exact: true }).fill("Reispfanne");
  const cookies = await page.context().cookies();
  for (const { name } of cookies.filter((c) => c.name !== "XSRF-TOKEN")) {
    await page.context().clearCookies({ name });
  }

  await card.getByRole("button", { name: "Speichern" }).click();

  const alert = page
    .getByRole("alert")
    .filter({ hasText: /abgemeldet/i })
    .filter({ hasText: /speicher/i });
  await expect(alert).toBeVisible();
  await expect(card.getByLabel("Name", { exact: true })).toHaveValue(
    "Reispfanne",
  );
  expect(puts).toHaveLength(0);

  const opened = page.context().waitForEvent("page");
  await alert.getByRole("link", { name: "Anmelden", exact: true }).click();
  const tab = await opened;
  await login(tab, email);
  await expect(tab.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  await tab.close();

  await card.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Reispfanne", level: 1 }),
  ).toBeVisible();
  await expect(alert).toHaveCount(0);
  // Read back from the server.
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Reispfanne", level: 1 }),
  ).toBeVisible();
});
