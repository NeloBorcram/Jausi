import { expect, test, type Route } from "@playwright/test";
import { addIngredient, offlineBadge, register, uniqueEmail } from "./helpers";

// #161: the server goes down while a recipe is being edited. The badge has to appear within
// the background probe interval without any user action, and the typed input has to survive
// the failed save. The interval (30 s) is shortened with Playwright's clock, so no test-only
// configuration in the product is needed.

const INTERVAL_MS = 30_000;
// The probe endpoint is not decided yet (/api/session or /actuator/health): block both.
const SERVER = /\/(api|actuator)\//;
const down = (route: Route) => route.abort("failed");

test("server outage while editing a recipe: badge without a user action, input survives the save", async ({
  page,
}) => {
  await page.clock.install();
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Reisgericht", level: 1 }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Zutaten bearbeiten" }).click();
  const name = page.getByLabel("Name", { exact: true });
  await expect(name).toHaveValue("Reisgericht");
  await name.fill("Reispfanne");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Anbraten.");

  await page.route(SERVER, down);
  await expect(offlineBadge(page)).toHaveCount(0);

  // No click, no input: only time passes.
  await page.clock.runFor(INTERVAL_MS + 1_000);
  await expect(offlineBadge(page)).toBeVisible({ timeout: 5_000 });

  // A save attempt (if still possible) must not lose the input.
  const save = page.getByRole("button", { name: "Speichern" });
  if (await save.isEnabled()) await save.click();
  await expect(name).toHaveValue("Reispfanne");
  await expect(
    page.getByRole("textbox", { name: "Zubereitung", exact: true }),
  ).toHaveValue("Anbraten.");

  // Server back: the badge goes away without a user action.
  await page.unroute(SERVER, down);
  await page.clock.runFor(INTERVAL_MS + 1_000);
  await expect(offlineBadge(page)).toHaveCount(0, { timeout: 5_000 });
  await expect(name).toHaveValue("Reispfanne");
});
