import { expect, test, type Locator, type Page } from "@playwright/test";
import { addIngredient, register, uniqueEmail } from "./helpers";

// UX package "matching": archive cards with a status badge, filter toggle,
// inline missing marks on the recipe page. Matching logic itself is covered
// in src/matching; these tests prove the visible result.

const MIN_TARGET_PX = 44;

async function createRecipe(
  page: Page,
  name: string,
  ingredients: string[],
): Promise<void> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  for (const ingredient of ingredients) await addIngredient(page, ingredient);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

async function fillPantry(page: Page, ingredients: string[]): Promise<void> {
  for (const ingredient of ingredients) await addIngredient(page, ingredient);
  await expect(
    page
      .getByRole("group", { name: "Zutaten im Vorrat" })
      .getByRole("listitem"),
  ).toHaveCount(ingredients.length);
}

/** Pantry Reis + Tomate; recipes: Tomatenreis (all there), Paprikareis (Ei, Paprika missing). */
async function prepare(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await fillPantry(page, ["Reis", "Tomate"]);
  await createRecipe(page, "Tomatenreis", ["Reis", "Tomate"]);
  await createRecipe(page, "Paprikareis", ["Reis", "Ei", "Paprika"]);
}

function card(page: Page, name: string): Locator {
  return page.getByRole("listitem").filter({ hasText: name });
}

/** A call to action may be a link or a button, it has to be prominent. */
async function expectProminent(target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TARGET_PX);
  const background = await target.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  expect(background).not.toBe("rgba(0, 0, 0, 0)");
}

test("archive: a recipe is one card with one link named after the recipe", async ({
  page,
}) => {
  await prepare(page);
  await page.goto("/recipes");

  const tomatenreis = card(page, "Tomatenreis");
  await expect(tomatenreis.getByRole("link")).toHaveCount(1);
  // The accessible name is the recipe name only, the status is not glued to it.
  const link = page.getByRole("link", { name: "Tomatenreis", exact: true });
  await expect(link).toBeVisible();
  // The whole card is the click target.
  const cardBox = await tomatenreis.boundingBox();
  const linkBox = await link.boundingBox();
  expect(linkBox!.width).toBeGreaterThanOrEqual(cardBox!.width * 0.9);
  expect(linkBox!.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);

  await tomatenreis.click({ position: { x: 5, y: 5 } });
  await expect(
    page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
  ).toBeVisible();
});

test("archive: status badge is a separate element, one line names what is missing", async ({
  page,
}) => {
  await prepare(page);
  await page.goto("/recipes");

  const full = card(page, "Tomatenreis");
  await expect(full.getByText("✓ alles da", { exact: true })).toBeVisible();
  // Nothing extra when all ingredients are there.
  await expect(full).toHaveText(/^\s*Tomatenreis\s*✓ alles da\s*$/);

  const partial = card(page, "Paprikareis");
  await expect(partial.getByText("2 fehlen", { exact: true })).toBeVisible();
  await expect(
    partial.getByText("Es fehlt: Ei, Paprika", { exact: true }),
  ).toBeVisible();
  await expect(partial.getByText("✓ alles da")).toHaveCount(0);
});

test("archive: a single missing ingredient reads '1 fehlt'", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await fillPantry(page, ["Reis"]);
  await createRecipe(page, "Eierreis", ["Reis", "Ei"]);
  await page.goto("/recipes");
  const item = card(page, "Eierreis");
  await expect(item.getByText("1 fehlt", { exact: true })).toBeVisible();
  await expect(item.getByText("Es fehlt: Ei", { exact: true })).toBeVisible();
});

test("archive: more than two missing ingredients are shortened to '+n'", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await createRecipe(page, "Eierspeis", ["Butter", "Ei", "Salz", "Zwiebel"]);
  await page.goto("/recipes");
  const item = card(page, "Eierspeis");
  await expect(item.getByText("4 fehlen", { exact: true })).toBeVisible();
  await expect(item.getByText(/^Es fehlt:/)).toHaveText(
    "Es fehlt: Butter, Ei +2",
  );
  await expect(item).not.toContainText("Salz");
  await expect(item).not.toContainText("Zwiebel");
  await expect(page.getByText("Dir fehlt")).toHaveCount(0);
});

test("archive: filter is a two-option toggle with counts", async ({ page }) => {
  await prepare(page);
  await page.goto("/recipes");

  const all = page.getByRole("button", { name: "Alle (2)" });
  const fully = page.getByRole("button", { name: "Alles da (1)" });
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(fully).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  for (const toggle of [all, fully]) {
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(
      MIN_TARGET_PX,
    );
  }

  await fully.click();
  await expect(fully).toHaveAttribute("aria-pressed", "true");
  await expect(all).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("link", { name: "Tomatenreis", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Paprikareis" })).toHaveCount(0);

  await all.click();
  await expect(
    page.getByRole("link", { name: "Paprikareis", exact: true }),
  ).toBeVisible();
});

test("archive: a filter without hits offers 'Filter aufheben'", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await fillPantry(page, ["Reis"]);
  await createRecipe(page, "Eierreis", ["Reis", "Ei"]);
  await page.goto("/recipes");

  await page.getByRole("button", { name: "Alles da (0)" }).click();
  await expect(
    page.getByText("Keine Rezepte mit allen Zutaten vorhanden"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Filter aufheben" }).click();
  await expect(
    page.getByRole("link", { name: "Eierreis", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Alle (1)" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("archive: '+ Rezept anlegen' is a prominent call to action", async ({
  page,
}) => {
  await prepare(page);
  await page.goto("/recipes");
  const create = page
    .getByRole("link", { name: "+ Rezept anlegen" })
    .or(page.getByRole("button", { name: "+ Rezept anlegen" }));
  await expectProminent(create);
  await create.click();
  await expect(page).toHaveURL(/\/recipes\/new$/);
});

test("archive: the empty archive offers a button to create a recipe", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes");
  await expect(page.getByText("Noch keine Rezepte")).toBeVisible();
  const create = page
    .getByRole("link", { name: /Rezept anlegen/ })
    .or(page.getByRole("button", { name: /Rezept anlegen/ }));
  await expect(create).toHaveCount(1);
  await expectProminent(create);
  await create.click();
  await expect(page).toHaveURL(/\/recipes\/new$/);
});

test("recipe: missing ingredients are marked inline, not listed twice", async ({
  page,
}) => {
  await prepare(page);
  await page.goto("/recipes");
  await page.getByRole("link", { name: "Paprikareis", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Paprikareis", level: 1 }),
  ).toBeVisible();

  await expect(
    page.getByText("2 Zutaten fehlen", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Fehlende Zutaten" }),
  ).toHaveCount(0);
  // Exact name match: a plain substring "Ei" would also match the "Reis" row.
  const row = (name: string) =>
    page
      .getByRole("listitem")
      .filter({ has: page.getByText(name, { exact: true }) });
  await expect(row("Ei")).toHaveCount(1);
  await expect(row("Ei").getByText("fehlt", { exact: true })).toBeVisible();
  await expect(
    row("Paprika").getByText("fehlt", { exact: true }),
  ).toBeVisible();
  await expect(row("Reis").getByText("✓ da", { exact: true })).toBeVisible();
  await expect(row("Reis").getByText("fehlt")).toHaveCount(0);
});

test("recipe: with everything at hand the summary says so and no row is marked missing", async ({
  page,
}) => {
  await prepare(page);
  await page.goto("/recipes");
  await page.getByRole("link", { name: "Tomatenreis", exact: true }).click();
  await expect(
    page.getByText("Alles da – Mengen nicht geprüft", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("fehlt")).toHaveCount(0);
  await expect(
    page.getByRole("listitem").filter({ hasText: "Tomate" }).getByText("✓ da"),
  ).toBeVisible();
});

test("recipe: back link, 'Bearbeiten' as action, separated destructive 'Löschen' behind confirmation", async ({
  page,
}) => {
  await prepare(page);
  await page.goto("/recipes");
  await page.getByRole("link", { name: "Tomatenreis", exact: true }).click();

  await expect(page.getByRole("link", { name: "‹ Rezepte" })).toBeVisible();

  const edit = page
    .getByRole("link", { name: "Bearbeiten" })
    .or(page.getByRole("button", { name: "Bearbeiten" }));
  const remove = page.getByRole("button", { name: "Löschen" });
  await expect(edit).toBeVisible();
  await expect(remove).toHaveClass(/destructive/);

  const editBox = (await edit.boundingBox())!;
  const removeBox = (await remove.boundingBox())!;
  expect(removeBox.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
  // Not glued to the primary action: below it or at least 16 px apart.
  const below = removeBox.y >= editBox.y + editBox.height;
  const gap = removeBox.x - (editBox.x + editBox.width);
  expect(below || gap >= 16).toBe(true);

  await remove.click();
  await expect(page.getByRole("alertdialog")).toContainText(
    "Rezept wirklich löschen?",
  );
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await page.getByRole("link", { name: "‹ Rezepte" }).click();
  await expect(page).toHaveURL(/\/recipes$/);
});

/** Answers every GET whose path matches with a 500 server error; other methods pass. */
async function failGet(page: Page, path: RegExp): Promise<void> {
  await page.route(
    (url) => path.test(url.pathname),
    (route) =>
      route.request().method() === "GET"
        ? route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ code: "INTERNAL_ERROR" }),
          })
        : route.fallback(),
  );
}

test("recipe: the back link stays when the recipe cannot be loaded", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await createRecipe(page, "Tomatenreis", ["Reis", "Tomate"]);
  await failGet(page, /^\/api\/recipes\/\d+$/);
  await page.reload();

  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
  ).toHaveCount(0);
  const back = page.getByRole("link", { name: "‹ Rezepte" });
  await expect(back).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\/recipes$/);
});

test("archive: without the pantry the disabled filter shows no count", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await createRecipe(page, "Eierreis", ["Reis", "Ei"]);
  await failGet(page, /^\/api\/pantry$/);
  await page.goto("/recipes");

  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Eierreis", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Alle (1)" })).toBeVisible();
  const fully = page.getByRole("button", { name: "Alles da", exact: true });
  await expect(fully).toBeVisible();
  await expect(fully).toBeDisabled();
  await expect(page.getByRole("button", { name: /Alles da \(/ })).toHaveCount(
    0,
  );
});
