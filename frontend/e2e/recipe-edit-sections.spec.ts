import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type Locator,
  type Page,
  type Request,
} from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  headerBack,
  register,
  uniqueEmail,
} from "./helpers";

// Issue #241 step 2: every area of the recipe page edits in place (head card, ingredients,
// preparation), each with its own Save and Cancel. Saving sends the whole recipe by PUT.

const MIN_TARGET_PX = 44;

async function box(target: Locator) {
  const b = await target.boundingBox();
  expect(b, "element has a box").not.toBeNull();
  return b!;
}

/** Recipe "Paprikareis": Reis 200 g, Ei 2 Stück; two steps. Returns the recipe URL. */
async function prepare(page: Page): Promise<string> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Paprikareis");
  for (const [name, quantity] of [
    ["Reis", "200 g"],
    ["Ei", "2 Stück"],
  ]) {
    await addIngredient(page, name);
    await page.getByLabel(`Menge für ${name}`).fill(quantity);
  }
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Reis kochen.\nPaprika schneiden.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Paprikareis", level: 1 }),
  ).toBeVisible();
  return page.url();
}

const head = (page: Page) => page.locator("[data-testid='recipe-head']");
const ingredients = (page: Page) =>
  page.locator("[data-testid='ingredients-card']");
const preparation = (page: Page) =>
  page.locator("[data-testid='preparation-card']");
const save = (card: Locator) => card.getByRole("button", { name: "Speichern" });
const cancel = (card: Locator) =>
  card.getByRole("button", { name: "Abbrechen" });
// The buttons are named like the section (DE) / "Edit ..." (EN); in the English test the
// labels are used directly.
const editHead = (page: Page) =>
  page.getByRole("button", { name: "Rezept bearbeiten" });
const editIngredients = (page: Page) =>
  page.getByRole("button", { name: "Zutaten bearbeiten" });
const editPreparation = (page: Page) =>
  page.getByRole("button", { name: "Zubereitung bearbeiten" });
const quantityField = (card: Locator, name: string) =>
  card.getByLabel(`Menge für ${name}`);
const unitField = (card: Locator, name: string) =>
  card.getByLabel(`Einheit für ${name}`);
const text = (card: Locator) =>
  card.getByRole("textbox", { name: "Zubereitung", exact: true });

/** Collects the PUT requests to the recipe. */
function trackPuts(page: Page): Request[] {
  const puts: Request[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && /\/api\/recipes\/\d+$/.test(r.url()))
      puts.push(r);
  });
  return puts;
}

async function openAll(page: Page, english = false): Promise<void> {
  const names = english
    ? ["Edit recipe", "Edit ingredients", "Edit preparation"]
    : ["Rezept bearbeiten", "Zutaten bearbeiten", "Zubereitung bearbeiten"];
  for (const name of names) await page.getByRole("button", { name }).click();
}

test("head card: edit opens name, servings and minutes in place, no navigation", async ({
  page,
}) => {
  const url = await prepare(page);
  await expect(head(page).getByText(/Portion|Min\./)).toHaveCount(0);
  await editHead(page).click();
  await expect(page).toHaveURL(url);
  const card = head(page);
  await expect(card.getByLabel("Name", { exact: true })).toHaveValue(
    "Paprikareis",
  );
  await expect(card.getByLabel("Portionen")).toHaveValue("");
  await expect(card.getByLabel("Zeit in Minuten")).toHaveValue("");
  // Single-line name.
  expect(
    await card.getByLabel("Name", { exact: true }).evaluate((el) => el.tagName),
  ).toBe("INPUT");
  await expect(save(card)).toBeVisible();
  await expect(cancel(card)).toBeVisible();
});

test("head card: Save first, 48 px high; stacked full width under 480 px, side by side from 480 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await prepare(page);
  await editHead(page).click();
  const card = head(page);
  const s = await box(save(card));
  const c = await box(cancel(card));
  expect(s.height).toBeCloseTo(48, 0);
  expect(c.height).toBeCloseTo(48, 0);
  expect(s.y, "Save above Cancel").toBeLessThan(c.y);
  expect(s.x).toBeCloseTo(c.x, 0);
  expect(s.width).toBeCloseTo(c.width, 0);
  expect(s.width, "full width").toBeGreaterThan(390 - 2 * 16 - 40);

  await page.setViewportSize({ width: 520, height: 800 });
  const s2 = await box(save(card));
  const c2 = await box(cancel(card));
  expect(s2.y, "same row").toBeCloseTo(c2.y, 0);
  expect(s2.x, "Save first").toBeLessThan(c2.x);
  expect(s2.height).toBeCloseTo(48, 0);
});

test("head card: saving shows the chips, sends the whole recipe by PUT, focus returns to the edit button", async ({
  page,
}) => {
  await prepare(page);
  const puts = trackPuts(page);
  await editHead(page).click();
  const card = head(page);
  await card.getByLabel("Name", { exact: true }).fill("Reispfanne");
  await card.getByLabel("Portionen").fill("4");
  await card.getByLabel("Zeit in Minuten").fill("40");
  await save(card).click();

  await expect(
    head(page).getByRole("heading", { name: "Reispfanne", level: 1 }),
  ).toBeVisible();
  await expect(
    head(page).getByText("4 Portionen", { exact: true }),
  ).toBeVisible();
  await expect(head(page).getByText("40 Min.", { exact: true })).toBeVisible();
  await expect(editHead(page)).toBeFocused();
  expect(puts).toHaveLength(1);
  expect(puts[0].postDataJSON()).toMatchObject({
    name: "Reispfanne",
    servings: 4,
    preparationMinutes: 40,
    instructions: "Reis kochen.\nPaprika schneiden.",
    ingredients: [{ quantity: "2 Stück" }, { quantity: "200 g" }],
  });
  await page.reload();
  await expect(
    head(page).getByText("4 Portionen", { exact: true }),
  ).toBeVisible();
});

test("head card: clearing servings and minutes removes the chips again", async ({
  page,
}) => {
  await prepare(page);
  await editHead(page).click();
  await head(page).getByLabel("Portionen").fill("2");
  await save(head(page)).click();
  await expect(head(page).getByText("2 Portionen")).toBeVisible();
  await editHead(page).click();
  await head(page).getByLabel("Portionen").fill("");
  await save(head(page)).click();
  await expect(head(page).getByText(/Portion/)).toHaveCount(0);
});

test("head card: out-of-range value shows a message in the card, input stays", async ({
  page,
}) => {
  await prepare(page);
  await editHead(page).click();
  const card = head(page);
  await card.getByLabel("Portionen").fill("100");
  await card.getByLabel("Zeit in Minuten").fill("1441");
  await save(card).click();
  await expect(card.getByRole("alert").first()).toBeVisible();
  await expect(card.getByLabel("Portionen")).toHaveValue("100");
  await expect(card.getByLabel("Zeit in Minuten")).toHaveValue("1441");
  await expect(card.getByLabel("Portionen")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(save(card)).toBeVisible();
});

test("head card: empty name is refused in the card, cancel discards and refocuses the edit button", async ({
  page,
}) => {
  await prepare(page);
  await editHead(page).click();
  const card = head(page);
  await card.getByLabel("Name", { exact: true }).fill("");
  await save(card).click();
  await expect(card.getByRole("alert")).toBeVisible();
  await cancel(card).click();
  await expect(
    head(page).getByRole("heading", { name: "Paprikareis", level: 1 }),
  ).toBeVisible();
  await expect(editHead(page)).toBeFocused();
  await editHead(page).click();
  await expect(head(page).getByLabel("Name", { exact: true })).toHaveValue(
    "Paprikareis",
  );
});

test("ingredients: one small card per ingredient: amount 2/5 and unit 3/5 side by side, name >= 100 px, remove 44x44", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const url = await prepare(page);
  await editIngredients(page).click();
  await expect(page).toHaveURL(url);
  const card = ingredients(page);
  await expect(quantityField(card, "Reis")).toHaveValue("200");
  await expect(unitField(card, "Reis")).toHaveValue("g");
  await expect(quantityField(card, "Ei")).toHaveValue("2");
  await expect(unitField(card, "Ei")).toHaveValue("Stück");

  for (const name of ["Reis", "Ei"]) {
    const amount = await box(quantityField(card, name));
    const unit = await box(unitField(card, name));
    const label = await box(card.getByText(name, { exact: true }));
    const remove = await box(
      card.getByRole("button", { name: `${name} entfernen` }),
    );
    expect(amount.width / (amount.width + unit.width)).toBeCloseTo(0.4, 1);
    expect(amount.height).toBeGreaterThanOrEqual(48);
    expect(label.width).toBeGreaterThanOrEqual(100);
    expect(remove.width).toBeCloseTo(44, 0);
    expect(remove.height).toBeCloseTo(44, 0);
    // Card: name and remove on top, amount and unit below on one line, no overlap.
    expect(unit.y + unit.height / 2).toBeCloseTo(
      amount.y + amount.height / 2,
      0,
    );
    expect(amount.y).toBeGreaterThanOrEqual(label.y + label.height - 1);
    expect(unit.x).toBeGreaterThanOrEqual(amount.x + amount.width - 1);
    expect(remove.x).toBeGreaterThanOrEqual(label.x + label.width - 1);
    expect(
      await card
        .getByText(name, { exact: true })
        .evaluate((el) => getComputedStyle(el).fontSize),
    ).toBe("15px");
  }
});

test("ingredients: remove button is a trash icon in a soft box, not a red X", async ({
  page,
}) => {
  await prepare(page);
  await editIngredients(page).click();
  const remove = ingredients(page).getByRole("button", {
    name: "Reis entfernen",
  });
  await expect(remove).toHaveText("");
  await expect(remove.locator("svg")).toHaveCount(1);
  const style = await remove.evaluate((el) => {
    const s = getComputedStyle(el);
    return { background: s.backgroundColor, color: s.color };
  });
  expect(style.background, "soft box has a fill").not.toBe("rgba(0, 0, 0, 0)");
  const [r, g, b] = style.color.match(/\d+/g)!.map(Number);
  expect(r > 180 && g < 80 && b < 80, "icon is not red").toBe(false);
});

test("ingredients: change amount and unit, save sends 'amount unit', view shows it", async ({
  page,
}) => {
  await prepare(page);
  const puts = trackPuts(page);
  await editIngredients(page).click();
  const card = ingredients(page);
  await quantityField(card, "Reis").fill("1,5");
  await unitField(card, "Reis").fill("kg");
  await save(card).click();

  await expect(
    page.locator("ul.ingredients > li").filter({ hasText: "Reis" }),
  ).toContainText("1,5 kg");
  await expect(editIngredients(page)).toBeFocused();
  expect(puts).toHaveLength(1);
  const body = puts[0].postDataJSON();
  expect(body.name).toBe("Paprikareis");
  expect(body.instructions).toBe("Reis kochen.\nPaprika schneiden.");
  expect(
    body.ingredients.map((i: { quantity?: string }) => i.quantity),
  ).toEqual(["2 Stück", "1,5 kg"]);
});

test("ingredients: amount only and empty amount and unit are stored as such", async ({
  page,
}) => {
  await prepare(page);
  const puts = trackPuts(page);
  await editIngredients(page).click();
  const card = ingredients(page);
  await unitField(card, "Reis").fill("");
  await quantityField(card, "Ei").fill("");
  await unitField(card, "Ei").fill("");
  await save(card).click();
  await expect(editIngredients(page)).toBeFocused();
  const quantities = puts[0]
    .postDataJSON()
    .ingredients.map((i: { quantity?: string | null }) => i.quantity ?? null);
  expect(quantities).toEqual([null, "200"]);
});

test("ingredients: search adds a row, remove deletes one, save keeps both", async ({
  page,
}) => {
  await prepare(page);
  await editIngredients(page).click();
  const card = ingredients(page);
  const search = card.getByRole("combobox", { name: "Zutat" });
  await expect(search).toHaveAttribute("placeholder", "+ Zutat suchen …");
  await search.fill("Paprika");
  await page
    .getByRole("option", { name: "Paprika", exact: true })
    .first()
    .waitFor();
  await search.press("Enter");
  await expect(quantityField(card, "Paprika")).toBeVisible();
  await quantityField(card, "Paprika").fill("1");
  await unitField(card, "Paprika").fill("EL");
  await card.getByRole("button", { name: "Ei entfernen" }).click();
  await expect(quantityField(card, "Ei")).toHaveCount(0);
  await save(card).click();
  await expect(page.locator("ul.ingredients > li")).toHaveCount(2);
  await expect(page.locator("ul.ingredients")).toContainText("1 EL");
  await expect(page.locator("ul.ingredients")).not.toContainText("Ei");
});

test("ingredients: cancel discards and refocuses the edit button", async ({
  page,
}) => {
  await prepare(page);
  await editIngredients(page).click();
  await quantityField(ingredients(page), "Reis").fill("999");
  await cancel(ingredients(page)).click();
  await expect(page.locator("ul.ingredients")).toContainText("200 g");
  await expect(editIngredients(page)).toBeFocused();
  await editIngredients(page).click();
  await expect(quantityField(ingredients(page), "Reis")).toHaveValue("200");
});

test("preparation: text field, grey hint, line numbers at the field instead of box and preview", async ({
  page,
}) => {
  const url = await prepare(page);
  await editPreparation(page).click();
  await expect(page).toHaveURL(url);
  const card = preparation(page);
  const field = text(card);
  await expect(field).toHaveValue("Reis kochen.\nPaprika schneiden.");
  const hint = card.getByText("Jede Zeile wird ein nummerierter Schritt.", {
    exact: true,
  });
  await expect(hint).toBeVisible();
  const grey = await hint.evaluate((el) => getComputedStyle(el).color);
  expect(grey).not.toBe("rgb(0, 0, 0)");
  // No preview list while editing.
  await expect(card.locator("ol.steps")).toHaveCount(0);
  // Line numbers sit left of the field text, one per line, and follow typing.
  const numbers = card.locator("[data-testid='line-numbers']");
  await expect(numbers).toHaveText(/1\s*2/);
  await field.fill("Eins\nZwei\nDrei");
  await expect(numbers).toHaveText(/1\s*2\s*3/);
  const n = await box(numbers);
  const f = await box(field);
  expect(n.x, "numbers inside the field frame").toBeGreaterThanOrEqual(f.x - 1);
  expect(n.x + n.width).toBeLessThanOrEqual(f.x + f.width);
});

test("preparation: save sends the text, view shows numbered steps, focus returns", async ({
  page,
}) => {
  await prepare(page);
  const puts = trackPuts(page);
  await editPreparation(page).click();
  await text(preparation(page)).fill("Erst.\n\n  Dann.  \nZuletzt.");
  await save(preparation(page)).click();
  await expect(page.locator("ol.steps > li")).toHaveText([
    /Erst\./,
    /Dann\./,
    /Zuletzt\./,
  ]);
  await expect(editPreparation(page)).toBeFocused();
  expect(puts).toHaveLength(1);
  expect(puts[0].postDataJSON()).toMatchObject({
    name: "Paprikareis",
    ingredients: [{ quantity: "2 Stück" }, { quantity: "200 g" }],
  });
});

test("preparation: empty text is refused in the card, input stays", async ({
  page,
}) => {
  await prepare(page);
  await editPreparation(page).click();
  await text(preparation(page)).fill("");
  await save(preparation(page)).click();
  await expect(preparation(page).getByRole("alert")).toBeVisible();
  await expect(save(preparation(page))).toBeVisible();
  await cancel(preparation(page)).click();
  await expect(editPreparation(page)).toBeFocused();
});

test("sections edit independently: both open, each saves on its own", async ({
  page,
}) => {
  await prepare(page);
  const puts = trackPuts(page);
  await editIngredients(page).click();
  await editPreparation(page).click();
  await quantityField(ingredients(page), "Reis").fill("300");
  await text(preparation(page)).fill("Neu und unfertig.");

  await save(ingredients(page)).click();
  await expect(editIngredients(page)).toBeFocused();
  // Ingredients saved with the saved preparation; the open preparation keeps its text.
  expect(puts).toHaveLength(1);
  expect(puts[0].postDataJSON().instructions).toBe(
    "Reis kochen.\nPaprika schneiden.",
  );
  expect(puts[0].postDataJSON().ingredients[1].quantity).toBe("300 g");
  await expect(text(preparation(page))).toHaveValue("Neu und unfertig.");

  await save(preparation(page)).click();
  await expect(editPreparation(page)).toBeFocused();
  expect(puts).toHaveLength(2);
  expect(puts[1].postDataJSON().instructions).toBe("Neu und unfertig.");
  // The second save carries the ingredients saved before.
  expect(puts[1].postDataJSON().ingredients[1].quantity).toBe("300 g");
});

test("connection error: message in the section, input stays, retry saves", async ({
  page,
}) => {
  await prepare(page);
  await editPreparation(page).click();
  await text(preparation(page)).fill("Neuer Text.");
  const handler = (route: import("@playwright/test").Route) =>
    route.request().method() === "PUT"
      ? route.abort("failed")
      : route.fallback();
  await page.route("**/api/recipes/*", handler);
  await save(preparation(page)).click();
  await expect(preparation(page).getByRole("alert")).toBeVisible();
  await expect(text(preparation(page))).toHaveValue("Neuer Text.");
  await page.unroute("**/api/recipes/*", handler);
  await save(preparation(page)).click();
  await expect(page.locator("ol.steps > li")).toHaveText([/Neuer Text\./]);
});

test("offline: the edit buttons are not usable, saving is not possible", async ({
  page,
  context,
}) => {
  await prepare(page);
  await editPreparation(page).click();
  await text(preparation(page)).fill("Offline getippt.");
  await context.setOffline(true);
  await expect(save(preparation(page))).toBeDisabled();
  await expect(editHead(page)).toHaveCount(0);
  await expect(editIngredients(page)).toHaveCount(0);
  await context.setOffline(false);
});

test("leaving with unsaved changes asks; staying keeps the input; unchanged leaves silently", async ({
  page,
}) => {
  await prepare(page);
  await editPreparation(page).click();
  await headerBack(page, "Rezepte").click();
  await expect(page).toHaveURL(/\/recipes$/);

  await page.getByRole("link", { name: "Paprikareis" }).click();
  await editPreparation(page).click();
  await text(preparation(page)).fill("Geändert.");
  await headerBack(page, "Rezepte").click();
  const dialog = page.getByRole("dialog", {
    name: "Ungespeicherte Änderungen",
  });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Weiter bearbeiten" }).click();
  await expect(text(preparation(page))).toHaveValue("Geändert.");
  await headerBack(page, "Rezepte").click();
  await page
    .getByRole("dialog", { name: "Ungespeicherte Änderungen" })
    .getByRole("button", { name: "Verwerfen" })
    .click();
  await expect(page).toHaveURL(/\/recipes$/);
});

test("English: labels, hint and chips come from the language file", async ({
  page,
}) => {
  await prepare(page);
  await chooseLanguage(page, "English");
  await page.getByRole("button", { name: "Edit recipe" }).click();
  await head(page).getByLabel("Servings").fill("4");
  await head(page).getByLabel("Time in minutes").fill("40");
  await head(page).getByRole("button", { name: "Save" }).click();
  await expect(
    head(page).getByText("4 servings", { exact: true }),
  ).toBeVisible();
  await expect(head(page).getByText("40 min", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit preparation" }).click();
  await expect(
    page.getByText("Each line becomes a numbered step.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit ingredients" }).click();
  const card = ingredients(page);
  // The catalog names follow the language: Reis is Rice.
  await expect(card.getByLabel("Amount for Rice")).toBeVisible();
  await expect(card.getByLabel("Unit for Rice")).toBeVisible();
  await expect(
    card.getByRole("combobox", { name: "Ingredient" }),
  ).toHaveAttribute("placeholder", "+ Search ingredient …");
  await expect(card.getByRole("button", { name: "Save" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Cancel" })).toBeVisible();
});

for (const width of [320, 360, 390]) {
  test(`layout at ${width}px with all three sections open: no overlap, no side scroll, targets >= 44 px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    await prepare(page);
    await openAll(page);
    await head(page)
      .getByLabel("Name", { exact: true })
      .fill("Donaudampfschifffahrtskapitänsmütze".repeat(2).slice(0, 60));
    await head(page).getByLabel("Portionen").fill("99");
    await head(page).getByLabel("Zeit in Minuten").fill("1440");
    await quantityField(ingredients(page), "Reis").fill("12345678");
    await unitField(ingredients(page), "Reis").fill("Packungen");
    await text(preparation(page)).fill("Ein sehr langer Schritt ".repeat(12));

    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, "page width").toBeLessThanOrEqual(client);

    for (const card of [head(page), ingredients(page), preparation(page)]) {
      const frame = await box(card);
      for (const control of await card
        .locator("input:visible, textarea:visible, button:visible")
        .all()) {
        const b = await box(control);
        expect(b.x).toBeGreaterThanOrEqual(frame.x - 1);
        expect(b.x + b.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
        expect(b.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
      }
    }
    for (const name of ["Reis", "Ei"]) {
      const [amount, unit, label, remove] = [
        await box(quantityField(ingredients(page), name)),
        await box(unitField(ingredients(page), name)),
        await box(ingredients(page).getByText(name, { exact: true })),
        await box(
          ingredients(page).getByRole("button", { name: `${name} entfernen` }),
        ),
      ];
      expect(unit.x, "amount left of unit").toBeGreaterThanOrEqual(
        amount.x + amount.width - 1,
      );
      expect(amount.y, "fields below the name").toBeGreaterThanOrEqual(
        label.y + label.height - 1,
      );
      expect(remove.x, "remove right of the name").toBeGreaterThanOrEqual(
        label.x + label.width - 1,
      );
    }
    for (const target of await page
      .locator("main a:visible, main button:visible")
      .all()) {
      expect((await box(target)).height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    }
  });
}

for (const language of ["Deutsch", "English"] as const) {
  test(`axe finds nothing with all sections open (${language})`, async ({
    page,
  }) => {
    await prepare(page);
    if (language === "English") await chooseLanguage(page, "English");
    await openAll(page, language === "English");
    await expect(
      page.locator("[data-testid='preparation-card'] textarea"),
    ).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
}
