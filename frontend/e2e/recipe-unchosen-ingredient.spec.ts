import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Issue #95 (US-04, US-06, WCAG 3.3.1): text typed into the ingredient field but not
// taken over from the suggestions must not be dropped silently on save.
// It reads and looks like the other field errors of the form. The create form and "Zutaten
// bearbeiten" on the recipe page each have their own code for it, so both are checked.
const message = (text: string) =>
  `Zutaten: Bitte „${text}“ aus den Vorschlägen wählen oder das Feld leeren.`;
const alreadyListed = (text: string) =>
  `Zutaten: ${text} steht schon im Rezept. Bitte das Feld leeren.`;
// Nothing to choose: the message says that the ingredient is not in the catalog.
const unknown = (text: string) =>
  new RegExp(`^Zutaten: (?=.*„${text}“)(?=.*nicht im Katalog).*$`);
// --danger in src/style.css
const DANGER = "rgb(163, 38, 42)";

const search = (page: Page) =>
  page.getByRole("combobox", { name: "Zutat", exact: true });
const save = (page: Page) =>
  page.getByRole("button", { name: "Speichern" }).click();
/** In the section the open suggestions lie over the save button, so it is pressed with Enter. */
const saveWithKeyboard = (page: Page) =>
  page.getByRole("button", { name: "Speichern" }).press("Enter");
const removeButton = (page: Page, name: string) =>
  page.getByRole("button", { name: `${name} entfernen`, exact: true });

/** Records every request that would store a recipe. */
function recipeWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (
      ["POST", "PUT"].includes(request.method()) &&
      /\/recipes(\/\d+)?$/.test(new URL(request.url()).pathname)
    )
      writes.push(request.method());
  });
  return writes;
}

/** A complete, valid create form with "Reis" as its only ingredient. */
async function fillCreateForm(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Eierreis");
  await addIngredient(page, "Reis");
  await expect(removeButton(page, "Reis")).toBeVisible();
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
}

/** The same recipe, saved, with "Zutaten bearbeiten" open on the recipe page. */
async function openIngredientsSection(page: Page): Promise<void> {
  await fillCreateForm(page);
  await save(page);
  await page.getByRole("button", { name: "Zutaten bearbeiten" }).click();
  await expect(page).toHaveURL(/\/recipes\/\d+$/);
  await expect(removeButton(page, "Reis")).toBeVisible();
}

async function expectBlocked(
  page: Page,
  text: string,
  expected: string | RegExp = message(text),
): Promise<void> {
  const field = search(page);
  const error = page.getByRole("alert").filter({ hasText: expected });
  await expect(error).toHaveText(expected);
  await expect(error).toHaveJSProperty("tagName", "P");
  await expect(error).toHaveCSS("color", DANGER);
  await expect(field).toHaveCSS("border-top-color", DANGER);
  await expect(field).toHaveAccessibleDescription(expected);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(text);
}

async function expectSaved(page: Page, ingredients: string[]): Promise<void> {
  await expect(page).toHaveURL(/\/recipes\/\d+$/);
  await expect(
    page.getByRole("heading", { name: "Eierreis", level: 1 }),
  ).toBeVisible();
  await expect(page.locator("ul.ingredients li > .ingredient-name")).toHaveText(
    ingredients,
  );
}

for (const [mode, open, submit] of [
  ["create", fillCreateForm, save],
  ["recipe page", openIngredientsSection, saveWithKeyboard],
] as const) {
  test(`${mode}: unchosen ingredient text blocks saving, each case with its own message, until chosen or cleared`, async ({
    page,
  }) => {
    await open(page);
    const url = page.url();
    const writes = recipeWrites(page);

    // Not in the catalog, so there is nothing to choose; the error replaces the hint.
    const hint = page.getByText("Zutat nicht im Katalog", { exact: true });
    await search(page).fill("Xyzzy");
    await expect(hint).toBeVisible();
    await submit(page);
    await expectBlocked(page, "Xyzzy", unknown("Xyzzy"));
    await expect(hint).toHaveCount(0);
    await expect(page.getByText("aus den Vorschlägen")).toHaveCount(0);
    await search(page).fill("");
    await expect(page.getByText(unknown("Xyzzy"))).toHaveCount(0);

    // Already in the recipe.
    await search(page).fill("Reis");
    await submit(page);
    await expectBlocked(page, "Reis", alreadyListed("Reis"));
    await expect(page.getByText(message("Reis"))).toHaveCount(0);
    await search(page).fill("");
    await expect(page.getByText(alreadyListed("Reis"))).toHaveCount(0);
    await expect(search(page)).not.toHaveCSS("border-top-color", DANGER);

    // In the catalog, but not chosen.
    await search(page).fill("Ei");
    await submit(page);
    await expectBlocked(page, "Ei");
    expect(page.url()).toBe(url);
    expect(writes).toEqual([]);

    await search(page).fill("Ei");
    await page.getByRole("option", { name: "Ei", exact: true }).click();
    await expect(removeButton(page, "Ei")).toBeVisible();
    await expect(page.getByText(message("Ei"))).toHaveCount(0);
    // Whitespace only counts as empty.
    await search(page).fill("   ");
    await submit(page);
    await expectSaved(page, ["Ei", "Reis"]);
  });
}

// An earlier save left "ingredients missing" at the group; text not taken over then must not
// add a second message.
test("unchosen text after a save without ingredients: one message only", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Eierreis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  const alerts = page
    .getByRole("group", { name: "Zutaten" })
    .getByRole("alert");
  await save(page);
  await expect(alerts).toHaveText(["Zutaten: Bitte ausfüllen."]);

  await search(page).fill("Xyzzy");
  await expect(page.getByText("Zutat nicht im Katalog")).toBeVisible();
  await save(page);
  await expect(alerts).toHaveText([unknown("Xyzzy")]);
  await expect(search(page)).toHaveAccessibleDescription(unknown("Xyzzy"));

  await search(page).fill("");
  await expect(alerts).toHaveText(["Zutaten: Bitte ausfüllen."]);
  await search(page).fill("Ei");
  await page.getByRole("option", { name: "Ei", exact: true }).waitFor();
  await save(page);
  await expect(alerts).toHaveText([message("Ei")]);
  await expect(search(page)).toHaveAccessibleDescription(message("Ei"));
});

// Escape closes the list before the suggestions have arrived: without a matching ingredient,
// saving must still say "not in catalog" instead of asking to choose from suggestions.
test("Escape before the suggestions arrive: saving names the right reason", async ({
  page,
}) => {
  await fillCreateForm(page);
  const writes = recipeWrites(page);
  const typeEscapeSave = async (text: string) => {
    await search(page).fill("");
    await search(page).fill(text);
    await search(page).press("Escape");
    await save(page);
  };

  // Right after typing.
  await typeEscapeSave("Xyzzy");
  await expectBlocked(page, "Xyzzy", unknown("Xyzzy"));
  await expect(page.getByText("aus den Vorschlägen")).toHaveCount(0);
  await typeEscapeSave("Ei");
  await expectBlocked(page, "Ei");

  // While the search is running: every answer is delayed, so Escape certainly comes first.
  await page.route(/\/ingredients\?/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await typeEscapeSave("Xyzzy");
  await expectBlocked(page, "Xyzzy", unknown("Xyzzy"));
  await expect(page.getByText("aus den Vorschlägen")).toHaveCount(0);
  expect(writes).toEqual([]);
});
