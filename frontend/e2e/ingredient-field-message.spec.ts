import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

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

async function openForm(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Eierreis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
}

test("unknown text stays unknown after Escape", async ({ page }) => {
  await openForm(page);
  await addIngredient(page, "Reis");
  await search(page).fill("Xyzzy");
  await expect(hint(page)).toBeVisible();
  await search(page).press("Escape");
  await expect(search(page)).toHaveValue("Xyzzy");

  await save(page);

  await expect(group(page).getByRole("alert")).toHaveText(UNKNOWN);
  await expect(page.getByText("aus den Vorschlägen")).toHaveCount(0);
});

test("unknown text typed after 'ingredients missing': one message only", async ({
  page,
}) => {
  await openForm(page);
  await save(page);
  await expect(group(page).getByRole("alert")).toHaveText([
    "Zutaten: Bitte ausfüllen.",
  ]);

  const answered = page.waitForResponse((response) =>
    response.url().includes("/api/ingredients?search=Xyzzy"),
  );
  await search(page).fill("Xyzzy");
  await answered;
  // Let the page show the answer.
  await page.waitForTimeout(300);

  // Either the red error or the catalog hint, not both.
  const messages = group(page)
    .getByRole("alert")
    .or(hint(page))
    .filter({ visible: true });
  await expect(messages).toHaveCount(1);
});
