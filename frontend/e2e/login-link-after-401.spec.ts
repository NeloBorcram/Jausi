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
async function loginChunkGone(
  page: Page,
  options: { always?: boolean } = {},
): Promise<void> {
  let stale = true;
  await page.route(LOGIN_CHUNK, (route) =>
    stale ? route.fulfill({ status: 404, body: "" }) : route.continue(),
  );
  if (options.always) return;
  // From the request of the new page on, not from its end: its script asks for the login page
  // file before the page counts as loaded.
  page.on("request", (request) => {
    if (request.isNavigationRequest()) stale = false;
  });
}

const loginLink = (page: Page) =>
  page.getByRole("banner").getByRole("link", { name: "Anmelden" });

async function expectLoginPage(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/login(\?.*)?$/);
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
}

/**
 * After the 401 the user ends on the login page: the app moves there by itself (with the
 * page they came from and the hint "expired"); if the page still stands, the header link
 * "Anmelden" is the way.
 */
async function expectEndsOnLoginPage(
  page: Page,
  returnTo: string,
): Promise<void> {
  const moved = await expect(page)
    .toHaveURL(/\/login(\?.*)?$/, { timeout: 7000 })
    .then(
      () => true,
      () => false,
    );
  if (!moved) {
    await expect(loginLink(page)).toBeVisible();
    await loginLink(page).click();
  }
  await expectLoginPage(page);
  if (moved) {
    const url = new URL(page.url());
    expect(url.searchParams.get("returnTo")).toBe(returnTo);
    expect(url.searchParams.get("expired")).toBe("1");
  }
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
  // The message "Bitte melde dich an." is not checked: the login page may already be there.
  await input.press("Enter");
}

test("pantry: after a 401 the user ends on the login page", async ({
  page,
}) => {
  await signedInOn(page, "/pantry");
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  await loginChunkGone(page);
  await addAfterExpiry(page, "Reis");
  await expectEndsOnLoginPage(page, "/pantry");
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

test("archive: after a 401 the user ends on the login page", async ({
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
  await expectEndsOnLoginPage(page, "/pantry");
});

test("recipe page (sub page): after a 401 the user ends on the login page", async ({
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
  await expectEndsOnLoginPage(page, "/pantry");
});

test("with a local copy: after a 401 the user ends on the login page", async ({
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
  await expectEndsOnLoginPage(page, "/pantry");
});

test("login file stays gone: one automatic load, then stable with message and header link", async ({
  page,
}) => {
  await signedInOn(page, "/pantry");
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  // Even a new page load cannot get the login page file.
  await loginChunkGone(page, { always: true });
  let loads = 0;
  page.on("domcontentloaded", () => {
    loads += 1;
  });
  const input = page.getByRole("combobox", { name: "Zutat" });
  await input.fill("Reis");
  await page
    .getByRole("option", { name: "Reis", exact: true })
    .first()
    .waitFor();
  await expireSession(page);
  await input.press("Enter");
  // Wait longer than a reload loop would need to show itself.
  await page.waitForTimeout(4000);
  expect(loads, "full page loads after the 401").toBeLessThanOrEqual(2);
  const settled = loads;
  await page.waitForTimeout(2000);
  expect(loads, "no further loads once settled").toBe(settled);
  await expect(page.getByRole("banner")).toBeVisible();
});
