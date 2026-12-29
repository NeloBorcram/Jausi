import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const EMAIL = "legacy@example.org";
const PASSWORD = "synthetic-test-password";
const FAILED = "Die Übernahme konnte nicht gestartet werden.";
const ACCOUNT = { accountId: "42", email: EMAIL, avatar: null };

/** No request writes to the deployed repository or real accounts. */
async function mockIdentity(
  page: Page,
  initial: { signedIn: boolean; linked: boolean },
) {
  let signedIn = initial.signedIn;
  let migrations = 0;
  const attempts: string[] = [];
  let pauseRetry: Promise<void> | undefined;
  let releaseRetry: (() => void) | undefined;

  const apiRequest = (url: URL) => url.pathname.startsWith("/api/");
  await page.route(apiRequest, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/session" && request.method() === "GET") {
      return signedIn
        ? route.fulfill({ json: ACCOUNT })
        : route.fulfill({
            status: 401,
            json: { error: { code: "UNAUTHENTICATED", fields: [] } },
          });
    }
    if (path === "/api/session" && request.method() === "POST") {
      attempts.push("login");
      expect(request.postDataJSON()).toEqual({
        email: EMAIL,
        password: PASSWORD,
      });
      signedIn = true;
      return route.fulfill({ json: ACCOUNT });
    }
    if (path === "/api/auth/options" && request.method() === "GET") {
      return route.fulfill({
        json: {
          enabled: true,
          linked: signedIn && initial.linked,
          canMigrate: signedIn && !initial.linked,
        },
      });
    }
    if (path === "/api/auth/migrate" && request.method() === "POST") {
      expect(signedIn).toBe(true);
      attempts.push(request.postDataJSON()?.replacementEmail ?? "original");
      migrations++;
      if (migrations > 1 && pauseRetry) await pauseRetry;
      return route.fulfill({
        status: 403,
        json: { error: { code: "FORBIDDEN", fields: [] } },
      });
    }
    if (path === "/api/auth/permissions" && request.method() === "GET") {
      return route.fulfill({
        json: { adminConsole: false, roles: ["USER"] },
      });
    }
    // The account page loads independent, read-only preference panels. Return
    // their real response shapes: aborting a normal read simulates an outage
    // and legitimately disables the migration retry along with all writes.
    if (request.method() === "GET") {
      if (path === "/api/theme-policy") {
        return route.fulfill({
          json: { theme: null, mode: "DEFAULT", revision: 0 },
        });
      }
      if (path === "/api/auth/features") {
        return route.fulfill({ json: { developerPreview: false } });
      }
      if (path === "/api/account/preferences") {
        return route.fulfill({
          json: {
            enabled: false,
            diet: null,
            preferredCookingMinutes: null,
            preferredServings: null,
          },
        });
      }
      if (path === "/api/account/feature-preferences") {
        return route.fulfill({ json: { tier: null, features: [] } });
      }
      if (path === "/api/account/starter-copy-preference") {
        return route.fulfill({ json: { mode: "ASK" } });
      }
    }
    if (
      ["/api/recipes", "/api/pantry"].includes(path) &&
      request.method() === "GET"
    ) {
      return route.fulfill({ json: [] });
    }
    // Never let an unexpected account write go through to a real backend.
    return route.abort();
  });

  return {
    attempts,
    migrations: () => migrations,
    holdRetry: () => {
      pauseRetry = new Promise<void>((resolve) => (releaseRetry = resolve));
    },
    releaseRetry: () => releaseRetry?.(),
  };
}

test("a failed address change requires fresh credentials and never retries with the old address", async ({
  page,
}) => {
  const mock = await mockIdentity(page, { signedIn: false, linked: false });
  await page.goto("/login?migration=1");
  const submit = page.getByRole("button", {
    name: "Konto verknüpfen",
    exact: true,
  });
  const replacement = page.getByLabel("Neue E-Mail-Adresse (optional)");
  for (const address of ["one@example.org", "two@example.org"]) {
    await expect(replacement).toHaveValue("");
    await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(EMAIL);
    await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
    await replacement.fill(address);
    await submit.click();
    await expect(page).toHaveURL(/\/account\?migrationFailed=replacement$/);
    await expect(
      page.getByRole("alert").filter({ hasText: FAILED }),
    ).toContainText("Passwort");
    await expect(submit).toHaveCount(0);
    await page
      .getByRole("link", { name: "Mit neuer Adresse erneut versuchen" })
      .click();
    await expect(page).toHaveURL(/\/login\?migration=1$/);
    await expect(page.getByLabel("Passwort", { exact: true })).toHaveValue("");
  }
  expect(mock.attempts).toEqual([
    "login",
    "one@example.org",
    "login",
    "two@example.org",
  ]);
});

test("callback rejection offers a fresh transfer without identifying a conflicting account", async ({
  page,
}) => {
  const mock = await mockIdentity(page, { signedIn: false, linked: false });
  await page.goto("/login?identityError=1");
  await expect(page.getByRole("alert")).toContainText("verifizierte");
  await page
    .getByRole("button", { name: "Bestehendes Jausi-Konto übernehmen" })
    .click();
  await expect(
    page.getByLabel("E-Mail-Adresse", { exact: true }),
  ).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(mock.attempts).toEqual([]);
});

test("legacy login stays usable if migration start fails, with feedback and a retry", async ({
  page,
}) => {
  const mock = await mockIdentity(page, { signedIn: false, linked: false });
  await page.goto("/login?migration=1");
  const submit = page.getByRole("button", {
    name: "Konto verknüpfen",
    exact: true,
  });
  // Wait for the identity options before submitting legacy credentials.
  await expect(submit).toBeVisible();
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(EMAIL);
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await submit.click();

  await expect(page).toHaveURL(/\/account\?migrationFailed=1$/);
  await expect(
    page.getByRole("alert").filter({ hasText: FAILED }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Anmeldekonto" })).toHaveCount(
    0,
  );
  await expect(submit).toBeEnabled();
  expect(mock.migrations()).toBe(1);

  // While a retry is outstanding, the trigger is disabled instead of sending
  // another request or pretending that an account was already linked.
  mock.holdRetry();
  try {
    await submit.click();
    const preparing = page.getByRole("button", {
      name: "Übernahme wird vorbereitet…",
    });
    await expect(preparing).toBeDisabled();
    await expect.poll(mock.migrations).toBe(2);
    await expect(
      page.getByRole("heading", { name: "Anmeldekonto" }),
    ).toHaveCount(0);
  } finally {
    mock.releaseRetry();
  }
  await expect(submit).toBeEnabled();
  await expect(
    page.getByRole("alert").filter({ hasText: FAILED }),
  ).toBeVisible();
  expect(mock.migrations()).toBe(2);
});

test("only a server-confirmed linked identity displays the connected-account indicator", async ({
  page,
}) => {
  const mock = await mockIdentity(page, { signedIn: true, linked: true });
  // A stale migration failure query must not mask a successful server-confirmed link.
  await page.goto("/account?migrationFailed=1");
  const identity = page.getByRole("region", {
    name: "Anmeldekonto",
    exact: true,
  });
  await expect(identity).toBeVisible();
  await expect(identity).toContainText(EMAIL);
  await expect(page.getByRole("alert").filter({ hasText: FAILED })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Konto verknüpfen", exact: true }),
  ).toHaveCount(0);
  expect(mock.migrations()).toBe(0);
});

test("central sign-in button stays centered at phone and desktop widths", async ({
  page,
}) => {
  await mockIdentity(page, { signedIn: false, linked: false });
  await page.goto("/login?expired=1");
  const card = page.locator(".jausi-login-identity-card");
  const button = card.getByRole("button");
  await expect(button).toBeVisible();
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    const cardBox = (await card.boundingBox())!;
    const buttonBox = (await button.boundingBox())!;
    expect(
      Math.abs(
        cardBox.x + cardBox.width / 2 - buttonBox.x - buttonBox.width / 2,
      ),
      `center difference at ${width}px`,
    ).toBeLessThanOrEqual(1);
  }
});
