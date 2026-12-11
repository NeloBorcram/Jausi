import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addIngredient, openRegister, register, uniqueEmail } from "./helpers";

/** Scans the current page; only serious and critical violations fail the test. */
async function scan(page: Page, name: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  for (const v of violations) {
    // Non-blocking findings stay visible in the HTML report.
    test.info().annotations.push({
      type: `axe ${name}`,
      description: `${v.impact}: ${v.id} (${v.nodes.length} nodes) ${v.help}`,
    });
  }
  const blocking = violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(blocking.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test("login and register pages have no serious accessibility violations (NFR-10)", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  await scan(page, "login");
  await openRegister(page);
  await expect(
    page.getByRole("heading", { name: "Konto anlegen" }),
  ).toBeVisible();
  await scan(page, "register");
});

test("app pages have no serious accessibility violations (NFR-10)", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(
    page.getByRole("group", { name: "Zutaten im Vorrat" }),
  ).toBeVisible();
  await scan(page, "pantry");

  await page.goto("/recipes");
  await expect(page.getByText("Noch keine Rezepte")).toBeVisible();
  await scan(page, "archive-empty");

  await page.getByRole("link", { name: "Rezept anlegen" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
  await addIngredient(page, "Reis");
  await expect(
    page.getByRole("button", { name: "Reis entfernen" }),
  ).toBeVisible();
  await scan(page, "recipe-form");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Reisgericht", level: 1 }),
  ).toBeVisible();
  await scan(page, "recipe-detail");

  await page.goto("/recipes");
  await expect(page.getByRole("link", { name: "Reisgericht" })).toBeVisible();
  await scan(page, "archive");
});
