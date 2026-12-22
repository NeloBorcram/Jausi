import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  mainNav,
  offlineBadge,
  offlinePopover,
  register,
  uniqueEmail,
} from "./helpers";

// One term everywhere (decision Roger, #165 follow-up): the mark reads "Offline" and no page
// says "Keine Verbindung". The mark at every width is in offline-header-layout.spec.ts.

/** Registers, saves one recipe and one pantry item, so every page has a local copy. */
async function dataLoaded(page: Page): Promise<string> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(page.getByText("Reis", { exact: true })).toBeVisible();
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("button", { name: "Löschen", exact: true }),
  ).toBeVisible();
  const recipeUrl = new URL(page.url()).pathname;
  await page.goto("/recipes");
  await expect(page.getByRole("link", { name: "Reisgericht" })).toBeVisible();
  await page.goto("/pantry");
  await expect(page.getByText("Reis", { exact: true })).toBeVisible();
  return recipeUrl;
}

async function noKeineVerbindung(page: Page): Promise<void> {
  await expect(
    page
      .getByText(/keine Verbindung|nur mit Verbindung|ohne Verbindung/i)
      .filter({
        visible: true,
      }),
  ).toHaveCount(0);
}

async function scan(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test("the mark reads 'Offline'; pantry, recipes and recipe never say 'Keine Verbindung'", async ({
  page,
  context,
}) => {
  const recipeUrl = await dataLoaded(page);
  await context.setOffline(true);

  const checkPage = async () => {
    const badge = offlineBadge(page);
    await expect(badge).toHaveText("Offline");
    await expect(badge.locator("svg")).toHaveAttribute("aria-hidden", "true");
    await noKeineVerbindung(page);
    await scan(page);
  };

  await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
  await expect(page.getByRole("link", { name: "Reisgericht" })).toBeVisible();
  await checkPage();

  await mainNav(page).getByRole("link", { name: "Vorrat" }).click();
  await expect(page.getByText("Reis", { exact: true })).toBeVisible();
  await checkPage();

  await mainNav(page).getByRole("link", { name: "Rezepte" }).click();
  await page.getByRole("link", { name: "Reisgericht" }).click();
  await expect(page).toHaveURL(recipeUrl);
  await expect(
    page
      .getByRole("main")
      .getByText("Offline: Bearbeiten und Löschen sind gerade nicht möglich.", {
        exact: true,
      }),
  ).toBeVisible();
  await checkPage();
});

test("the popover is titled 'Offline' and explains what offline means; axe finds nothing", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await dataLoaded(page);
  await context.setOffline(true);
  await offlineBadge(page).click();
  const popover = offlinePopover(page);
  await expect(popover).toBeVisible();
  await expect(
    popover.getByText("Offline – nur lesen", { exact: true }),
  ).toBeVisible();
  await expect(
    popover.getByText(
      "Offline heißt: keine Verbindung zum Server. Du kannst alles lesen, aber nichts ändern.",
    ),
  ).toBeVisible();
  await expect(
    popover.getByText(/Stand: \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/),
  ).toBeVisible();
  await scan(page);
});
