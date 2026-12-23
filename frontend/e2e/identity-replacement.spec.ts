import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, register, uniqueEmail } from "./helpers";

// The packaged E2E app uses the legacy profile. Stub only the centralized
// migration options and handoff, while exercising actual old password login.
test.use({ serviceWorkers: "block" });

const replacement = "verified@example.org";
const newEmail = "#migration-replacement-email";
const oidc = "**/oauth2/authorization/keycloak";

async function openMigration(page: Page): Promise<string> {
  const oldEmail = uniqueEmail().replace("@example.org", "@test.invalid");
  await register(page, oldEmail);
  await page.getByRole("button", { name: "Konto-Menü" }).click();
  await page.getByRole("link", { name: "Konto", exact: true }).click();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.route("**/api/auth/options", (route) =>
    route.fulfill({
      json: { enabled: true, canMigrate: false, linked: false },
    }),
  );
  await page.route(oidc, (route) =>
    route.fulfill({ contentType: "text/plain", body: "OIDC handoff" }),
  );
  await page.goto("/login?migration=1");
  await expect(page.locator(newEmail)).toBeVisible();
  await expect(page.locator(newEmail)).toHaveAccessibleName(/E-Mail/);
  await expect(page.locator(newEmail)).not.toHaveAttribute("required", "");
  await page.locator("#login-email").fill(oldEmail);
  await page.locator("#login-password").fill(PASSWORD);
  return oldEmail;
}

for (const address of [replacement, ""]) {
  test(`legacy migration explicitly sends ${address ? "replacement address" : "no replacement"}`, async ({
    page,
  }) => {
    await openMigration(page);
    await page.route("**/api/auth/migrate", (route) =>
      route.fulfill({ status: 204 }),
    );
    await page.locator(newEmail).fill(address);
    const migration = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        request.url().endsWith("/api/auth/migrate"),
    );
    await page.locator('#legacy-login-form button[type="submit"]').click();
    const request = await migration;
    if (address) {
      expect(request.postDataJSON()).toEqual({ replacementEmail: address });
    } else {
      expect(request.postData()).toBeNull();
    }
    await expect(page).toHaveURL(/\/oauth2\/authorization\/keycloak$/);
  });
}

test("incorrect old password never initiates replacement or OIDC", async ({
  page,
}) => {
  await openMigration(page);
  await page.locator(newEmail).fill(replacement);
  await page.locator("#login-password").fill("incorrect-password");
  const calls: string[] = [];
  page.on("request", (request) => {
    if (
      request.url().endsWith("/api/auth/migrate") ||
      request.url().endsWith("/oauth2/authorization/keycloak")
    )
      calls.push(request.url());
  });
  await page.locator('#legacy-login-form button[type="submit"]').click();
  await expect(page.getByRole("alert")).toHaveText(
    "E-Mail oder Passwort falsch",
  );
  await expect(page).toHaveURL(/\/login\?migration=1$/);
  expect(calls).toEqual([]);
});
