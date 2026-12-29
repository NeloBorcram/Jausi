import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  pantryTick,
  register,
  uniqueEmail,
  xsrf,
} from "./helpers";

// A tab that stays open while the app is replaced on the server (restart, new build) still
// runs the old script. Its login page file (a lazily loaded chunk) is gone, so the move to the
// login page fails. The app then loads the login page afresh.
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

/** After the 401 the app moves to the login page by itself, with the way back and the hint. */
async function expectEndsOnLoginPage(
  page: Page,
  returnTo: string,
): Promise<void> {
  await expect(page).toHaveURL(/\/login(\?.*)?$/, { timeout: 7000 });
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  const url = new URL(page.url());
  expect(url.searchParams.get("returnTo")).toBe(returnTo);
  expect(url.searchParams.get("expired")).toBe("1");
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

test("pantry with a local copy: a change answered with 401 leads to the login page", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(pantryTick(page, "Reis")).toBeChecked();
  // Loaded afresh: the copy exists, but no login page file is loaded yet.
  await page.goto("/pantry");
  await expect(pantryTick(page, "Reis")).toBeChecked();
  await loginChunkGone(page);
  await addAfterExpiry(page, "Ei");
  await expectEndsOnLoginPage(page, "/pantry");
});

test("archive: moving to the pantry answered with 401 leads to the login page", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes");
  await expect(
    page.getByRole("heading", { name: "Rezeptarchiv" }),
  ).toBeVisible();
  // Let the archive's initial background reads finish before expiring the session.
  // They may refresh the session cookie even after a client-side cookie removal.
  await page.waitForLoadState("networkidle");
  await loginChunkGone(page);
  // End the session on the server without informing the open application tab,
  // as happens with a timeout. A late refresh cannot reinstate the old session.
  const ended = await page.request.delete("/api/session", {
    headers: await xsrf(page),
  });
  expect(ended.status()).toBe(204);
  expect((await page.request.get("/api/session")).status()).toBe(401);
  // The pantry loads its list on opening: that request answers 401.
  const answer = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/pantry" &&
      response.request().method() === "GET",
  );
  await page.getByRole("link", { name: "Vorrat" }).first().click();
  expect((await answer).status()).toBe(401);
  await expectEndsOnLoginPage(page, "/pantry");
});

test("login file stays gone: one automatic load, then stable with the header", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/pantry");
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  // Even a new page load cannot get the login page file.
  await loginChunkGone(page, { always: true });
  let loads = 0;
  let failedAfterLoad = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest()) loads += 1;
  });
  page.on("response", (response) => {
    if (loads > 0 && LOGIN_CHUNK.test(response.url())) failedAfterLoad += 1;
  });
  await addAfterExpiry(page, "Reis");
  // The new page fails on the file as well: this is where a reload loop would go on.
  await expect
    .poll(() => failedAfterLoad, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1);
  await page.waitForTimeout(1000);
  expect(loads, "full page loads after the 401").toBeLessThanOrEqual(2);
  const settled = loads;
  await page.waitForTimeout(1000);
  expect(loads, "no further loads once settled").toBe(settled);
  await expect(page.getByRole("banner")).toBeVisible();
});
