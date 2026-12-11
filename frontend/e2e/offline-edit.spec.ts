import { expect, test, type Route } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// US-30: the recipe edit page cannot be used without a connection. With a local copy of the
// recipe it has to say so instead of showing only its heading.

const SENTENCE = "Offline: Bearbeiten ist gerade nicht möglich.";
const API = "**/api/**";

const failures: [string, (route: Route) => Promise<void>][] = [
  ["no connection", (route) => route.abort("failed")],
  ["HTTP 502", (route) => route.fulfill({ status: 502, body: "Bad gateway" })],
];

for (const [label, failure] of failures) {
  test(`recipe edit opened with a local copy and ${label} says that editing needs a connection`, async ({
    page,
  }) => {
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
    const detail = new URL(page.url()).pathname;
    // The archive stores the local copy.
    await page.goto("/recipes");
    await expect(page.getByRole("main").getByText("Reisgericht")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => localStorage.getItem("jausi.offline.recipes")),
      )
      .toContain("Reisgericht");

    await page.route(API, failure);
    await page.goto(`${detail}/edit`);

    const sentence = page.getByRole("main").getByText(SENTENCE);
    await expect(sentence).toBeVisible();
    await expect(page.getByRole("button", { name: "Speichern" })).toHaveCount(
      0,
    );

    await page.unroute(API, failure);
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
      "Reisgericht",
      { timeout: 20_000 },
    );
    await expect(sentence).toHaveCount(0);
  });
}

// Without a local copy the page must offer a way back and a retry, like the recipe page.
test("recipe edit opened directly without connection and without a local copy offers back and retry", async ({
  page,
}) => {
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
  const detail = new URL(page.url()).pathname;
  await page.evaluate(() => localStorage.removeItem("jausi.offline.recipes"));

  await page.route(API, (route) => route.abort("failed"));
  await page.goto(`${detail}/edit`);
  const main = page.getByRole("main");
  await expect(
    main.getByText("Offline: Hier ist noch nichts gespeichert."),
  ).toBeVisible();

  const back = main.getByRole("link", { name: /Zurück|‹ Rezepte/ });
  const retry = main.getByRole("button", { name: /Erneut/ });
  await expect.soft(back).toBeVisible();
  await expect(retry).toBeVisible();

  // Shorter than the first automatic probe (5 s), so the button does the loading.
  await page.unroute(API);
  await retry.click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Reisgericht",
    { timeout: 3_000 },
  );

  await page.route(API, (route) => route.abort("failed"));
  await page.evaluate(() => localStorage.removeItem("jausi.offline.recipes"));
  await page.reload();
  await back.click();
  await expect(page).toHaveURL(/\/recipes(\/\d+)?$/);
});
