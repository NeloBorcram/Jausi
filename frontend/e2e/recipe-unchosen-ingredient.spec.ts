import { expect, test, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// Issue #95 (US-04, US-06, WCAG 3.3.1): text typed into the ingredient field but not
// taken over from the suggestions must not be dropped silently on save.
// It reads and looks like the other field errors of the form.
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

async function openEditForm(page: Page): Promise<void> {
  await fillCreateForm(page);
  await save(page);
  await page.getByRole("link", { name: "Zutaten bearbeiten" }).click();
  await expect(page).toHaveURL(/\/recipes\/\d+\/edit$/);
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

async function chooseSuggestion(page: Page, name: string): Promise<void> {
  await search(page).fill(name);
  await page.getByRole("option", { name, exact: true }).click();
  await expect(removeButton(page, name)).toBeVisible();
  await expect(page.getByText(message(name))).toHaveCount(0);
}

for (const [mode, open] of [
  ["create", fillCreateForm],
  ["edit", openEditForm],
] as const) {
  test.describe(`unchosen ingredient text on ${mode}`, () => {
    test("blocks saving; choosing the suggestion allows it", async ({
      page,
    }) => {
      await open(page);
      const url = page.url();
      const writes = recipeWrites(page);

      await search(page).fill("Ei");
      await save(page);

      await expectBlocked(page, "Ei");
      expect(page.url()).toBe(url);
      expect(writes).toEqual([]);

      await chooseSuggestion(page, "Ei");
      await save(page);
      await expectSaved(page, ["Ei", "Reis"]);
    });

    test("blocks saving; clearing the field allows it", async ({ page }) => {
      await open(page);
      const writes = recipeWrites(page);

      // Not in the catalog, so there is nothing to choose.
      await search(page).fill("Xyzzy");
      await save(page);

      await expectBlocked(page, "Xyzzy", unknown("Xyzzy"));
      await expect(page.getByText("aus den Vorschlägen")).toHaveCount(0);
      expect(writes).toEqual([]);

      await search(page).fill("");
      await expect(page.getByText(unknown("Xyzzy"))).toHaveCount(0);
      await save(page);
      await expectSaved(page, ["Reis"]);
    });

    test("text naming a listed ingredient asks to clear the field", async ({
      page,
    }) => {
      await open(page);
      const writes = recipeWrites(page);

      await search(page).fill("Reis");
      await save(page);

      await expectBlocked(page, "Reis", alreadyListed("Reis"));
      await expect(page.getByText(message("Reis"))).toHaveCount(0);
      expect(writes).toEqual([]);

      await search(page).fill("");
      await expect(page.getByText(alreadyListed("Reis"))).toHaveCount(0);
      await expect(search(page)).not.toHaveCSS("border-top-color", DANGER);
      await save(page);
      await expectSaved(page, ["Reis"]);
    });

    test("unknown text: the error replaces the catalog hint", async ({
      page,
    }) => {
      await open(page);
      const hint = page.getByText("Zutat nicht im Katalog", { exact: true });
      await search(page).fill("Xyzzy");
      await expect(hint).toBeVisible();

      await save(page);

      await expectBlocked(page, "Xyzzy", unknown("Xyzzy"));
      await expect(hint).toHaveCount(0);
    });

    test("whitespace only counts as empty", async ({ page }) => {
      await open(page);
      await search(page).fill("   ");
      await save(page);
      await expectSaved(page, ["Reis"]);
    });
  });
}

// An earlier save left "ingredients missing" at the group; text not taken over then must not
// add a second message.
for (const [label, text, expected] of [
  ["unknown text", "Xyzzy", unknown("Xyzzy")],
  ["unchosen suggestion", "Ei", message("Ei")],
] as const) {
  test(`${label} after a save without ingredients: one message only`, async ({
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

    await search(page).fill(text);
    if (text === "Ei")
      await page.getByRole("option", { name: text, exact: true }).waitFor();
    else await expect(page.getByText("Zutat nicht im Katalog")).toBeVisible();
    await save(page);

    await expect(alerts).toHaveText([expected]);
    await expect(search(page)).toHaveAccessibleDescription(expected);
  });
}

// Escape closes the list before the suggestions have arrived: without a matching ingredient,
// saving must still say "not in catalog" instead of asking to choose from suggestions.

/** Delays every ingredient search, so Escape is certainly pressed before the answer. */
async function slowSearch(page: Page): Promise<void> {
  await page.route(/\/ingredients\?/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
}

for (const [mode, open] of [
  ["create", fillCreateForm],
  ["edit", openEditForm],
] as const) {
  for (const [moment, prepare] of [
    ["right after typing", async () => {}],
    ["while the search is running", slowSearch],
  ] as const) {
    test(`${mode}: unknown text, Escape ${moment}: not in catalog on save`, async ({
      page,
    }) => {
      await open(page);
      await prepare(page);
      const writes = recipeWrites(page);

      await search(page).fill("Xyzzy");
      await search(page).press("Escape");
      await save(page);

      await expectBlocked(page, "Xyzzy", unknown("Xyzzy"));
      await expect(page.getByText("aus den Vorschlägen")).toHaveCount(0);
      expect(writes).toEqual([]);
    });
  }
}

test("matching text, Escape right after typing: asks to choose on save", async ({
  page,
}) => {
  await fillCreateForm(page);
  const writes = recipeWrites(page);

  await search(page).fill("Ei");
  await search(page).press("Escape");
  await save(page);

  await expectBlocked(page, "Ei");
  expect(writes).toEqual([]);
});
