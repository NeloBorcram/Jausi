import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const EMAIL = "legacy@example.org";
const PASSWORD = "synthetic-test-password";
const FAILED = "Die Übernahme konnte nicht gestartet werden.";

/** No request writes to the deployed repository or real accounts. */
async function mockIdentity(
  page: Page,
  initial: { signedIn: boolean; linked: boolean },
) {
  let signedIn = initial.signedIn;
  let migrations = 0;
  let pauseRetry: Promise<void> | undefined;
  let releaseRetry: (() => void) | undefined;

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/session" && request.method() === "GET") {
      return signedIn
        ? route.fulfill({ json: { email: EMAIL, avatar: null } })
        : route.fulfill({
            status: 401,
            json: { error: { code: "UNAUTHENTICATED", fields: [] } },
          });
    }
    if (path === "/api/session" && request.method() === "POST") {
      expect(request.postDataJSON()).toEqual({
        email: EMAIL,
        password: PASSWORD,
      });
      signedIn = true;
      return route.fulfill({ json: { email: EMAIL, avatar: null } });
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
      migrations++;
      if (migrations > 1 && pauseRetry) await pauseRetry;
      return route.fulfill({
        status: 403,
        json: { error: { code: "FORBIDDEN", fields: [] } },
      });
    }
    if (path === "/api/auth/permissions" && request.method() === "GET") {
      return route.fulfill({ json: { adminConsole: false, roles: ["USER"] } });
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
    migrations: () => migrations,
    holdRetry: () => {
      pauseRetry = new Promise<void>((resolve) => (releaseRetry = resolve));
    },
    releaseRetry: () => releaseRetry?.(),
  };
}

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
  await expect(page.getByText("Konto verknüpft", { exact: true })).toHaveCount(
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
      page.getByText("Konto verknüpft", { exact: true }),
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
  await expect(
    page.getByText("Konto verknüpft", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: FAILED })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Konto verknüpfen", exact: true }),
  ).toHaveCount(0);
  expect(mock.migrations()).toBe(0);
});
