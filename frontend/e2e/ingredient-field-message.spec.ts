import { expect, test, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// The ingredient field of the recipe form says one true thing at a time (issue #95).

const search = (page: Page) =>
  page.getByRole("combobox", { name: "Zutat", exact: true });
const save = (page: Page) =>
  page.getByRole("button", { name: "Speichern" }).click();
const hint = (page: Page) =>
  page.getByText("Zutat nicht im Katalog", { exact: true });
const group = (page: Page) => page.getByRole("group", { name: "Zutaten" });
// Nothing to choose: the message says that the ingredient is not in the catalog.
const UNKNOWN = /^Zutaten: (?=.*„Xyzzy“)(?=.*nicht im Katalog).*$/;

test("unknown text after 'ingredients missing': one message at a time, and it stays unknown after Escape", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Eierreis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await save(page);
  await expect(group(page).getByRole("alert")).toHaveText([
    "Zutaten: Bitte ausfüllen.",
  ]);

  // The catalog hint takes the place of the red error.
  await search(page).fill("Xyzzy");
  await expect(hint(page)).toBeVisible();
  const messages = group(page)
    .getByRole("alert")
    .or(hint(page))
    .filter({ visible: true });
  await expect(messages).toHaveCount(1);

  await search(page).press("Escape");
  await expect(search(page)).toHaveValue("Xyzzy");
  await save(page);

  await expect(group(page).getByRole("alert")).toHaveText([UNKNOWN]);
  await expect(page.getByText("aus den Vorschlägen")).toHaveCount(0);
});
