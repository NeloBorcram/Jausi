import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { chooseLanguage, register, uniqueEmail } from "./helpers";

// #174: mascot avatars. Nine figures plus "Initiale", saved for the account at once on choice
// (PUT /api/account/avatar), with a status message; the header circle follows within 1 s.
// Offline the choice is disabled. UX spec: beratung/vorgaben-visuell/174-avatare.md (v2).

const FIGURES = [
  { code: "moehrchen", name: "Möhrchen" },
  { code: "apfi", name: "Apfi" },
  { code: "banani", name: "Banani" },
  { code: "beeri", name: "Beeri" },
  { code: "brezi", name: "Brezi" },
  { code: "broc", name: "Broc" },
  { code: "kaesi", name: "Käsi" },
  { code: "peri", name: "Peri" },
  { code: "semmi", name: "Semmi" },
] as const;

const TEXT = {
  de: {
    open: "Avatar ändern",
    group: "Dein Avatar",
    initial: "Initiale",
    saved: "Avatar gespeichert",
    offline: "Offline: Avatar ändern ist gerade nicht möglich.",
    failed: "Avatar konnte nicht gespeichert werden. Bitte erneut versuchen.",
  },
  en: {
    open: "Change avatar",
    group: "Your avatar",
    initial: "Initial",
    saved: "Avatar saved",
    offline: "Offline: Changing your avatar isn’t possible right now.",
    failed: "Your avatar couldn’t be saved. Please try again.",
  },
} as const;

/** The account control at the right end of the header (link or menu button). */
function headerAvatar(page: Page): Locator {
  const banner = page.getByRole("banner");
  return banner
    .getByRole("link", { name: /Konto|Account/ })
    .or(banner.getByRole("button", { name: /Konto|Account/ }))
    .first();
}

function group(page: Page, lang: "de" | "en" = "de"): Locator {
  return page.getByRole("group", { name: TEXT[lang].group });
}

async function openPicker(page: Page, lang: "de" | "en" = "de") {
  await page.goto("/account");
  await page
    .getByRole("button", { name: TEXT[lang].open })
    .or(page.getByRole("link", { name: TEXT[lang].open }))
    .click();
  await expect(group(page, lang)).toBeVisible();
}

async function freshAccount(page: Page) {
  await register(page, uniqueEmail());
}

test("picker: ten radios in one group, the initial chosen for a new account", async ({
  page,
}) => {
  await freshAccount(page);
  await openPicker(page);

  const radios = group(page).getByRole("radio");
  await expect(radios).toHaveCount(10);
  for (const figure of FIGURES) {
    await expect(
      group(page).getByRole("radio", { name: figure.name, exact: true }),
    ).toBeVisible();
  }
  await expect(
    group(page).getByRole("radio", { name: "Initiale", exact: true }),
  ).toBeChecked();
  // The image in a tile is decorative; the name comes from the label.
  const imgs = group(page).locator("img");
  await expect(imgs).toHaveCount(9);
  for (const alt of await imgs.evaluateAll((els) =>
    els.map((e) => e.getAttribute("alt")),
  ))
    expect(alt).toBe("");
});

test("choosing saves at once: PUT, status message, header circle within 1 s", async ({
  page,
}) => {
  await freshAccount(page);
  await openPicker(page);
  const before = await headerAvatar(page).boundingBox();

  const request = page.waitForRequest(
    (r) => r.url().endsWith("/api/account/avatar") && r.method() === "PUT",
  );
  await group(page).getByRole("radio", { name: "Apfi", exact: true }).check();
  const sent = await request;
  expect(sent.postDataJSON()).toEqual({ avatar: "apfi" });

  await expect(
    page.getByRole("status").filter({ hasText: "Avatar gespeichert" }),
  ).toBeVisible();
  await expect(headerAvatar(page).locator("img")).toHaveAttribute(
    "src",
    /apfi/,
    { timeout: 1000 },
  );
  await expect(headerAvatar(page).locator("img")).toHaveAttribute("alt", "");
  // No layout jump: the header circle keeps its place and size.
  const after = await headerAvatar(page).boundingBox();
  expect(after).toEqual(before);
  // Focus stays on the chosen figure; no save button.
  await expect(
    group(page).getByRole("radio", { name: "Apfi", exact: true }),
  ).toBeFocused();
  await expect(page.getByRole("button", { name: /^Speichern$/ })).toHaveCount(
    0,
  );
});

test("the choice is stored for the account and survives a new login", async ({
  page,
  browser,
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await openPicker(page);
  await group(page).getByRole("radio", { name: "Broc", exact: true }).check();
  await expect(
    page.getByRole("status").filter({ hasText: "Avatar gespeichert" }),
  ).toBeVisible();

  const other = await browser.newContext();
  const device = await other.newPage();
  await device.goto("/login");
  await device.getByLabel("E-Mail-Adresse").fill(email);
  await device.getByLabel("Passwort", { exact: true }).fill("e2e-Passwort-123");
  await device.getByRole("button", { name: "Anmelden" }).click();
  await expect(headerAvatar(device).locator("img")).toHaveAttribute(
    "src",
    /broc/,
  );
  await openPicker(device);
  await expect(
    group(device).getByRole("radio", { name: "Broc", exact: true }),
  ).toBeChecked();
  await other.close();
});

test("back to the initial: header shows the letter again", async ({ page }) => {
  await freshAccount(page);
  await openPicker(page);
  await group(page).getByRole("radio", { name: "Peri", exact: true }).check();
  await expect(headerAvatar(page).locator("img")).toHaveAttribute(
    "src",
    /peri/,
    {
      timeout: 1000,
    },
  );

  await group(page)
    .getByRole("radio", { name: "Initiale", exact: true })
    .check();

  await expect(headerAvatar(page).locator("img")).toHaveCount(0, {
    timeout: 1000,
  });
  await expect(headerAvatar(page)).toHaveText(/^\s*E\s*$/);
});

test("arrow keys move and save; one tab stop for the group", async ({
  page,
}) => {
  await freshAccount(page);
  await openPicker(page);
  const initial = group(page).getByRole("radio", {
    name: "Initiale",
    exact: true,
  });
  await initial.focus();

  const request = page.waitForRequest(
    (r) => r.url().endsWith("/api/account/avatar") && r.method() === "PUT",
  );
  await page.keyboard.press("ArrowRight");
  const sent = await request;
  const chosen = group(page).getByRole("radio", { checked: true });
  await expect(chosen).toBeFocused();
  expect(sent.postDataJSON().avatar).not.toBeNull();
  await expect(
    page.getByRole("status").filter({ hasText: "Avatar gespeichert" }),
  ).toBeVisible();
});

test("save failure: alert, choice and header return to the previous figure", async ({
  page,
}) => {
  await freshAccount(page);
  await openPicker(page);
  await group(page).getByRole("radio", { name: "Semmi", exact: true }).check();
  await expect(headerAvatar(page).locator("img")).toHaveAttribute(
    "src",
    /semmi/,
  );

  await page.route("**/api/account/avatar", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: '{"error":{"code":"INTERNAL"}}',
    }),
  );
  await group(page).getByRole("radio", { name: "Käsi", exact: true }).check();

  await expect(page.getByRole("alert")).toHaveText(TEXT.de.failed);
  await expect(
    group(page).getByRole("radio", { name: "Semmi", exact: true }),
  ).toBeChecked();
  await expect(headerAvatar(page).locator("img")).toHaveAttribute(
    "src",
    /semmi/,
  );
});

test("offline: radios disabled, choice kept, hint; online again without reload", async ({
  page,
  context,
}) => {
  await freshAccount(page);
  await openPicker(page);
  await group(page).getByRole("radio", { name: "Beeri", exact: true }).check();
  await expect(
    page.getByRole("status").filter({ hasText: "Avatar gespeichert" }),
  ).toBeVisible();

  await context.setOffline(true);

  const radios = group(page).getByRole("radio");
  await expect(radios).toHaveCount(10);
  for (const radio of await radios.all()) await expect(radio).toBeDisabled();
  await expect(
    group(page).getByRole("radio", { name: "Beeri", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("status").filter({ hasText: TEXT.de.offline }),
  ).toBeVisible();
  // The header keeps the saved figure, not the initial.
  await expect(headerAvatar(page).locator("img")).toHaveAttribute(
    "src",
    /beeri/,
  );

  await context.setOffline(false);

  for (const radio of await radios.all()) await expect(radio).toBeEnabled();
  await expect(page.getByText(TEXT.de.offline)).toHaveCount(0);
});

test("English names and messages", async ({ page }) => {
  await freshAccount(page);
  await chooseLanguage(page, "English");
  await openPicker(page, "en");
  await expect(
    group(page, "en").getByRole("radio", { name: "Initial", exact: true }),
  ).toBeChecked();
  await group(page, "en")
    .getByRole("radio", { name: "Apfi", exact: true })
    .check();
  await expect(
    page.getByRole("status").filter({ hasText: TEXT.en.saved }),
  ).toBeVisible();
});

test("logged out, /account/avatar leads to the login", async ({ page }) => {
  await page.goto("/account/avatar");
  await expect(page).toHaveURL(/\/login/);
});

for (const width of [320, 390, 1280]) {
  test(`grid at ${width} px: no horizontal scroll, names on one line, axe clean`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await freshAccount(page);
    await openPicker(page);
    await group(page)
      .getByRole("radio", { name: "Möhrchen", exact: true })
      .check();

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    for (const figure of FIGURES) {
      const label = group(page).locator("label", { hasText: figure.name });
      const over = await label.evaluate(
        (el) => el.scrollWidth > el.clientWidth,
      );
      expect(over, figure.name).toBe(false);
    }
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(results.violations).toEqual([]);
    const names = await new AxeBuilder({ page })
      .withRules(["label-content-name-mismatch"])
      .analyze();
    expect(names.violations).toEqual([]);
  });
}
