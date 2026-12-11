import { expect, test } from "@playwright/test";
import {
  login,
  openRegister,
  PASSWORD,
  register,
  uniqueEmail,
} from "./helpers";

test("failed login shows one generic message (US-24)", async ({ page }) => {
  await login(page, uniqueEmail(), "falsches-Passwort-1");
  await expect(page.getByRole("alert")).toHaveText(
    "E-Mail oder Passwort falsch",
  );
  await expect(page).toHaveURL(/\/login$/);
});

// Issue #102: empty fields are reported per field, as on the registration page.
for (const [label, email, password] of [
  ["both fields", "", ""],
  ["the e-mail", "", PASSWORD],
  ["the password", "niemand@example.org", ""],
] as const) {
  test(`login with ${label} empty asks to fill in and sends no request`, async ({
    page,
  }) => {
    await page.goto("/login");
    const emailInput = page.getByLabel("E-Mail-Adresse");
    const passwordInput = page.getByLabel("Passwort", { exact: true });
    await emailInput.fill(email);
    await passwordInput.fill(password);
    const logins: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/api/session"))
        logins.push(request.url());
    });

    await page.getByRole("button", { name: "Anmelden" }).click();

    for (const [input, value] of [
      [emailInput, email],
      [passwordInput, password],
    ] as const) {
      if (value === "") {
        await expect(input).toHaveAttribute("aria-invalid", "true");
        await expect(input).toHaveAccessibleDescription("Bitte ausfüllen.");
      } else {
        await expect(input).not.toHaveAttribute("aria-invalid", "true");
        await expect(input).toHaveAccessibleDescription("");
      }
    }
    // One alert per empty field and no generic message.
    const empty = [email, password].filter((value) => value === "").length;
    await expect(page.getByRole("alert")).toHaveText(
      Array<string>(empty).fill("Bitte ausfüllen."),
    );
    await expect(page).toHaveURL(/\/login$/);
    expect(logins).toEqual([]);
  });
}

test("login field errors disappear once both fields are sent", async ({
  page,
}) => {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Anmelden" });
  await submit.click();
  await expect(page.getByRole("alert")).toHaveCount(2);

  await page.getByLabel("E-Mail-Adresse").fill(uniqueEmail());
  await page
    .getByLabel("Passwort", { exact: true })
    .fill("falsches-Passwort-1");
  await submit.click();

  await expect(page.getByRole("alert")).toHaveText(
    "E-Mail oder Passwort falsch",
  );
  await expect(page.getByLabel("E-Mail-Adresse")).not.toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(
    page.getByLabel("Passwort", { exact: true }),
  ).not.toHaveAttribute("aria-invalid", "true");
});

test("logout returns to login and protected pages redirect (US-24)", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.getByRole("button", { name: "Konto-Menü" }).click();
  await page.getByRole("link", { name: "Konto", exact: true }).click();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login$/);

  for (const path of ["/pantry", "/recipes", "/account"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("logging in again in the same tab after logout works (US-24)", async ({
  page,
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await page.getByRole("button", { name: "Konto-Menü" }).click();
  await page.getByRole("link", { name: "Konto", exact: true }).click();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login$/);

  // No page.goto here: a reload would fetch a fresh CSRF cookie and hide the problem.
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
});

test("account deletion removes the credentials (US-26)", async ({ page }) => {
  const email = uniqueEmail();
  await register(page, email);
  await page.getByRole("button", { name: "Konto-Menü" }).click();
  await page.getByRole("link", { name: "Konto", exact: true }).click();
  await page.getByRole("button", { name: "Konto löschen" }).click();
  await page
    .getByLabel("Zur Bestätigung dein Passwort eingeben")
    .fill(PASSWORD);
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByText("Konto wirklich löschen?")).toBeVisible();
  await page
    .getByRole("button", { name: "Ja, Konto endgültig löschen" })
    .click();
  await expect(page).toHaveURL(/\/login$/);

  await login(page, email);
  await expect(page.getByRole("alert")).toHaveText(
    "E-Mail oder Passwort falsch",
  );
});

// Bug: the 401 of the session check races the first navigation; while the router is still at the
// start location the route does not count as public, so a logged-out visitor is sent to /login.
test("a direct link to /register shows the registration page (US-23)", async ({
  page,
}) => {
  await page.goto("/register");
  await expect(
    page.getByRole("heading", { name: "Konto anlegen" }),
  ).toBeVisible();
});

test("a limited registration shows a message and stays on the form", async ({
  page,
}) => {
  await openRegister(page);
  await page.route("**/api/account", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 429,
          headers: { "Retry-After": "600" },
          json: {
            error: { code: "TOO_MANY_ATTEMPTS", message: "Too many attempts." },
          },
        })
      : route.fallback(),
  );
  await page.getByLabel("E-Mail-Adresse").fill(uniqueEmail());
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Konto anlegen" }).click();

  await expect(page.getByRole("alert")).toHaveText(
    "Zu viele Versuche. Bitte später erneut versuchen.",
  );
  await expect(page).toHaveURL(/\/register$/);
});
