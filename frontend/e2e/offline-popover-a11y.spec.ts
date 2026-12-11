import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  offlineBadge,
  offlinePopover,
  register,
  uniqueEmail,
} from "./helpers";

// #164: the offline popover is usable with assistive technology and names the copy's time.
//
// The badge is a disclosure button (WAI-ARIA Disclosure pattern: aria-expanded, aria-controls).
// The popover holds no controls and does not take the focus, so it is not a dialog (that role
// promises focus management) and no landmark (a region appearing in the header would clutter
// the landmark list). It is supplementary text to the badge: role "note", named by its title.

const EXPLANATION =
  "Offline heißt: keine Verbindung zum Server. Du kannst alles lesen, aber nichts ändern.";
/** The date format of the former headline, e.g. "Stand: 05.12.2026, 21:45". */
const COPY_DATE = /Stand: \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/;

function mainNav(page: Page) {
  return page.getByRole("navigation", { name: "Hauptnavigation" });
}

function popover(page: Page) {
  return page.getByRole("note", { name: "Offline – nur lesen" });
}

/** Registers and loads the pantry with one ingredient twice, so a local copy exists. */
async function pantryWithReis(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(page.getByText("Reis", { exact: true })).toBeVisible();
  await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
  await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
  await expect(page.getByText("Reis", { exact: true })).toBeVisible();
}

async function goOffline(
  page: Page,
  context: import("@playwright/test").BrowserContext,
) {
  await pantryWithReis(page);
  await context.setOffline(true);
  await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
  await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
  await expect(offlineBadge(page)).toBeVisible();
}

/** Every id in aria-controls names an element of the page. */
async function expectControlsResolve(page: Page): Promise<void> {
  const controls = await offlineBadge(page).getAttribute("aria-controls");
  if (controls === null) return;
  for (const id of controls.split(/\s+/).filter(Boolean)) {
    await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
  }
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    violations.map((v) => `${v.impact}: ${v.id} ${v.help} (${v.nodes.length})`),
  ).toEqual([]);
}

test("(1) the open popover is a note named by its title", async ({
  page,
  context,
}) => {
  await goOffline(page, context);
  await offlineBadge(page).click();

  await expect(popover(page)).toBeVisible();
  await expect(popover(page)).toContainText(EXPLANATION);
});

test("(2) aria-controls of the badge never points to a missing element", async ({
  page,
  context,
}) => {
  await goOffline(page, context);
  const badge = offlineBadge(page);
  await expectControlsResolve(page);

  await badge.click();
  await expect(badge).toHaveAttribute("aria-controls", /.+/);
  await expectControlsResolve(page);
  const id = (await badge.getAttribute("aria-controls"))!;
  await expect(page.locator(`[id="${id}"]`)).toContainText(EXPLANATION);

  await page.keyboard.press("Escape");
  await expect(badge).toHaveAttribute("aria-expanded", "false");
  await expectControlsResolve(page);
});

test("(3) the badge is described by the explanation, open and closed", async ({
  page,
  context,
}) => {
  await goOffline(page, context);
  const badge = offlineBadge(page);
  const description = new RegExp(EXPLANATION.replace(/\./g, "\\."));

  await expect(badge).toHaveAccessibleDescription(description);
  await badge.click();
  await expect(badge).toHaveAccessibleDescription(description);
});

for (const [name, path, heading] of [
  ["pantry", "Vorrat", "Vorrat"],
  ["recipes", "Rezepte", "Rezeptarchiv"],
] as const) {
  test(`(4) the popover names the time of the local copy on the ${name} page`, async ({
    page,
    context,
  }) => {
    await pantryWithReis(page);
    await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
    await expect(
      page.getByRole("heading", { name: "Rezeptarchiv", level: 1 }),
    ).toBeVisible();
    await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
    await context.setOffline(true);
    await mainNav(page).getByRole("link", { name: path }).click();
    await expect(
      page.getByRole("heading", { name: heading, level: 1 }),
    ).toBeVisible();

    await offlineBadge(page).click();

    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeVisible();
    await expect(page.getByText(COPY_DATE)).toBeVisible();
  });
}

for (const width of [360, 1280]) {
  test(`(5) axe finds no violations offline at ${width} px with the popover closed and open`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    await goOffline(page, context);

    await expectNoAxeViolations(page);
    await offlineBadge(page).click();
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeVisible();
    await expectNoAxeViolations(page);
  });
}
