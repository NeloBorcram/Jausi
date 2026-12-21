import { expect, test, type Page } from "@playwright/test";
import { addIngredient, createRecipe, register, uniqueEmail } from "./helpers";

// A tab that stays open while the app is replaced on the server (restart, new build) still
// runs the old script. Its login page file (a lazily loaded chunk) is gone, so the move to the
// login page fails. The user then sees "Anmelden" in the header, but the link does nothing.
// The service worker is blocked, because it would serve the old files from its cache.
test.use({ serviceWorkers: "block" });

const LOGIN_CHUNK = /\/assets\/LoginPage-[^/]*\.js/;

/** Ends the session like an expiry: every cookie but the CSRF token goes. */
async function expireSession(page: Page): Promise<void> {
  const cookies = await page.context().cookies();
  for (const { name } of cookies.filter((c) => c.name !== "XSRF-TOKEN")) {
    await page.context().clearCookies({ name });
  }
}

/**
 * The login page file is gone for the script already running. A new page load (reload,
 * full navigation) gets the new files, so it works again.
 */
async function loginChunkGone(page: Page): Promise<void> {
  let stale = true;
  await page.route(LOGIN_CHUNK, (route) =>
    stale ? route.fulfill({ status: 404, body: "" }) : route.continue(),
  );
  page.on("domcontentloaded", () => {
    stale = false;
  });
}

const loginLink = (page: Page) =>
  page.getByRole("banner").getByRole("link", { name: "Anmelden" });

async function expectLoginPage(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/login(\?.*)?$/);
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
}

/** Registers, then loads the page afresh, so no login page file is loaded yet. */
async function signedInOn(page: Page, path: string): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto(path);
}

/** Types a name, waits for the suggestion, then ends the session and confirms. */
async function addAfterExpiry(page: Page, name: string): Promise<void> {
  const input = page.getByRole("combobox", { name: "Zutat" });
  await input.fill(name);
  await page.getByRole("option", { name, exact: true }).first().waitFor();
  await expireSession(page);
  await input.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("Bitte melde dich an.");
}

test("pantry: after a 401 the header link leads to the login page", async ({
  page,
}) => {
  await signedInOn(page, "/pantry");
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  await loginChunkGone(page);
  await addAfterExpiry(page, "Reis");
  await expect(loginLink(page)).toBeVisible();
  await loginLink(page).click();
  await expectLoginPage(page);
});

test("pantry: after a 401 the app does not stay on the protected page", async ({
  page,
}) => {
  await signedInOn(page, "/pantry");
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  await loginChunkGone(page);
  const input = page.getByRole("combobox", { name: "Zutat" });
  await input.fill("Reis");
  await page
    .getByRole("option", { name: "Reis", exact: true })
    .first()
    .waitFor();
  await expireSession(page);
  await input.press("Enter");
  await expectLoginPage(page);
});

test("archive: after a 401 the header link leads to the login page", async ({
  page,
}) => {
  await signedInOn(page, "/recipes");
  await expect(
    page.getByRole("heading", { name: "Rezeptarchiv" }),
  ).toBeVisible();
  await loginChunkGone(page);
  await expireSession(page);
  // The pantry loads its list on opening: that request answers 401.
  await page.getByRole("link", { name: "Vorrat" }).first().click();
  await expect(loginLink(page)).toBeVisible();
  await loginLink(page).click();
  await expectLoginPage(page);
});

test("recipe page (sub page): after a 401 the header link leads to the login page", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  const path = await createRecipe(page, "Omelett", ["Ei"]);
  await page.goto(path);
  await expect(
    page.getByRole("heading", { name: "Omelett", level: 1 }),
  ).toBeVisible();
  await loginChunkGone(page);
  await expireSession(page);
  await page.getByRole("link", { name: "Vorrat" }).first().click();
  await expect(loginLink(page)).toBeVisible();
  await loginLink(page).click();
  await expectLoginPage(page);
});

test("with a local copy: after a 401 the header link leads to the login page", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await createRecipe(page, "Omelett", ["Ei"]);
  // The pantry and the archive have been loaded, so both copies exist.
  await page.goto("/pantry");
  await expect(
    page.getByRole("listitem").filter({ hasText: "Reis" }),
  ).toBeVisible();
  await loginChunkGone(page);
  await addAfterExpiry(page, "Ei");
  await expect(loginLink(page)).toBeVisible();
  await loginLink(page).click();
  await expectLoginPage(page);
});
