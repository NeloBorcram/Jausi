import { expect, test, type Page } from "@playwright/test";
import {
  createRecipe,
  headerBack,
  reconnected,
  register,
  uniqueEmail,
} from "./helpers";

// US-30: the recipe edit page cannot be used without a connection. With a local copy of the
// recipe it has to say so instead of showing only its heading.

const SENTENCE = "Offline: Bearbeiten ist gerade nicht möglich.";
const API = "**/api/**";

/** Drops every request to the server; returns how to end that. */
async function dropAll(page: Page): Promise<() => Promise<void>> {
  await page.route(API, (route) => route.abort("failed"));
  return () => page.unroute(API);
}

test("recipe edit opened with a local copy and no connection says that editing needs one, and shows the form after reconnect", async ({
  page,
}) => {
  await page.clock.install();
  await register(page, uniqueEmail());
  const detail = await createRecipe(page, "Reisgericht", ["Reis"]);
  // The archive stores the local copy.
  await page.goto("/recipes");
  await expect(page.getByRole("main").getByText("Reisgericht")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("jausi.offline.v2.recipes")),
    )
    .toContain("Reisgericht");

  const restore = await dropAll(page);
  await page.goto(`${detail}/edit`);

  const sentence = page.getByRole("main").getByText(SENTENCE);
  await expect(sentence).toBeVisible();
  // Loads stay without an alert, the badge says it.
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Speichern" })).toHaveCount(0);

  await restore();
  await reconnected(page);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Reisgericht",
  );
  await expect(sentence).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

// Without a local copy the page must offer a way back and a retry, like the recipe page.
test("recipe edit opened directly without connection and without a local copy offers back and retry", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  const detail = await createRecipe(page, "Reisgericht", ["Reis"]);
  await page.evaluate(() =>
    localStorage.removeItem("jausi.offline.v2.recipes"),
  );

  const restore = await dropAll(page);
  await page.goto(`${detail}/edit`);
  const main = page.getByRole("main");
  const notice = main.getByText("Offline: Hier ist noch nichts gespeichert.");
  await expect(notice).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Speichern" })).toHaveCount(0);

  const back = headerBack(page, "Rezept");
  const retry = main.getByRole("button", { name: /Erneut/ });
  await expect.soft(back).toBeVisible();
  await expect(retry).toBeVisible();

  // Shorter than the first automatic probe (5 s), so the button does the loading.
  await restore();
  await retry.click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Reisgericht",
    { timeout: 3_000 },
  );
  await expect(notice).toHaveCount(0);

  await dropAll(page);
  await page.evaluate(() =>
    localStorage.removeItem("jausi.offline.v2.recipes"),
  );
  await page.reload();
  await back.click();
  await expect(page).toHaveURL(/\/recipes(\/\d+)?$/);
});
