import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type Request,
} from "@playwright/test";
import {
  chooseLanguage,
  register,
  uniqueEmail,
  addIngredient,
} from "./helpers";

// Issue #241: before a section of the recipe page is saved, the session is asked for the
// account. Another account on this browser gets nothing written; the input stays.

async function prepare(page: Page): Promise<void> {
  await register(page, uniqueEmail());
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

const LABELS = {
  de: {
    edit: "Rezept bearbeiten",
    save: "Speichern",
    message: "Nicht gespeichert: Inzwischen ist ein anderes Konto angemeldet.",
  },
  en: {
    edit: "Edit recipe",
    save: "Save",
    message: "Not saved: a different account is signed in now.",
  },
} as const;

for (const lang of ["de", "en"] as const) {
  test(`${lang}: another account signed in gets nothing, the input stays`, async ({
    page,
    browser,
  }) => {
    const t = LABELS[lang];
    await prepare(page);
    if (lang === "en") await chooseLanguage(page, "English");
    const puts = trackPuts(page);
    await page.getByRole("button", { name: t.edit }).click();
    const card = page.locator("[data-testid='recipe-head']");
    await card.getByLabel("Name", { exact: true }).fill("Reispfanne");
    const other = await switchAccount(page, browser);

    await card.getByRole("button", { name: t.save, exact: true }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: t.message }),
    ).toBeVisible();
    await expect(card.getByLabel("Name", { exact: true })).toHaveValue(
      "Reispfanne",
    );
    expect(puts, "no PUT to the recipe").toHaveLength(0);
    const stored = await other.request.get("/api/recipes");
    expect(await stored.json(), "recipes of the other account").toEqual([]);
    await other.close();
  });
}

test("preparation: another account signed in gets nothing, the input stays", async ({
  page,
  browser,
}) => {
  await prepare(page);
  const puts = trackPuts(page);
  await page.getByRole("button", { name: "Zubereitung bearbeiten" }).click();
  const card = page.locator("[data-testid='preparation-card']");
  const field = card.getByRole("textbox", { name: "Zubereitung", exact: true });
  await field.fill("Reis kochen.\nSalzen.");
  const other = await switchAccount(page, browser);

  await card.getByRole("button", { name: "Speichern" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: LABELS.de.message }),
  ).toBeVisible();
  await expect(field).toHaveValue("Reis kochen.\nSalzen.");
  expect(puts).toHaveLength(0);
  await other.close();
});

test("same account: the check passes and the PUT happens", async ({ page }) => {
  await prepare(page);
  const puts = trackPuts(page);
  const checks: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/session")) checks.push(r.method());
  });
  await page.getByRole("button", { name: "Rezept bearbeiten" }).click();
  const card = page.locator("[data-testid='recipe-head']");
  await card.getByLabel("Name", { exact: true }).fill("Reispfanne");

  await card.getByRole("button", { name: "Speichern" }).click();

  await expect(
    page.getByRole("heading", { name: "Reispfanne", level: 1 }),
  ).toBeVisible();
  expect(checks, "session asked before the save").toEqual(["GET"]);
  expect(puts).toHaveLength(1);
  await expect(
    page.getByRole("alert").filter({ hasText: LABELS.de.message }),
  ).toHaveCount(0);
});

test("expired session: nothing is written, the input stays, signed-out message", async ({
  page,
}) => {
  await prepare(page);
  const puts = trackPuts(page);
  await page.getByRole("button", { name: "Rezept bearbeiten" }).click();
  const card = page.locator("[data-testid='recipe-head']");
  await card.getByLabel("Name", { exact: true }).fill("Reispfanne");
  const cookies = await page.context().cookies();
  for (const { name } of cookies.filter((c) => c.name !== "XSRF-TOKEN")) {
    await page.context().clearCookies({ name });
  }

  await card.getByRole("button", { name: "Speichern" }).click();

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /abgemeldet/i })
      .filter({ hasText: /speicher/i }),
  ).toBeVisible();
  await expect(card.getByLabel("Name", { exact: true })).toHaveValue(
    "Reispfanne",
  );
  expect(puts).toHaveLength(0);
});
