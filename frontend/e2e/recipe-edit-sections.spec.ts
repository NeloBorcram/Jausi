import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type Locator,
  type Page,
  type Request,
  type Route,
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
// This is how the app edits recipes; the full form at /recipes/:id/edit is no longer linked.
// The ingredient cards themselves are in ingredient-unit-card.spec.ts, typed text that was not
// chosen in recipe-unchosen-ingredient.spec.ts, the focus after removing in
// recipe-edit-remove-focus.spec.ts.

const MIN_TARGET_PX = 44;
const LONG_WORD = "Donaudampfschifffahrtskapitaen".repeat(12);

async function box(target: Locator) {
  const b = await target.boundingBox();
  expect(b, "element has a box").not.toBeNull();
  return b!;
}

const REIS_AND_EI: [string, string][] = [
  ["Reis", "200 g"],
  ["Ei", "2 Stück"],
];
const LONG_NAMES: [string, string][] = [
  ["Paprikapulver", "1 TL"],
  ["Vanillezucker", "2 Packungen"],
  ["Ei", "2 Stück"],
];

async function expectNoSideScroll(page: Page, what: string): Promise<void> {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, `${what}: page width`).toBeLessThanOrEqual(client);
}

/** Recipe "Paprikareis" with two steps. Returns the recipe URL. */
async function prepare(page: Page, items = REIS_AND_EI): Promise<string> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Paprikareis");
  for (const [name, quantity] of items) {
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
// The detailed ingredient row, not the identically named quick-selection button.
const ingredientName = (card: Locator, name: string) =>
  card.getByRole("listitem").getByText(name, { exact: true });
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

async function expectNoAxeViolations(page: Page): Promise<void> {
  const tags = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  const mismatch = await new AxeBuilder({ page })
    .withRules(["label-content-name-mismatch"])
    .analyze();
  expect(
    [...tags.violations, ...mismatch.violations].map(
      (v) => `${v.id}: ${v.help}`,
    ),
  ).toEqual([]);
}

test("head card: edits in place, one PUT sends the whole recipe, the chips follow, focus returns to the edit button", async ({
  page,
}) => {
  const url = await prepare(page);
  const puts = trackPuts(page);
  await expect(head(page).getByText(/Portion|Min\./)).toHaveCount(0);
  await editHead(page).click();
  await expect(page).toHaveURL(url);
  const card = head(page);
  await expect(card.getByLabel("Name", { exact: true })).toHaveValue(
    "Paprikareis",
  );
  await expect(card.getByLabel("Portionen")).toHaveValue("");
  await expect(card.getByLabel("Zeit in Minuten")).toHaveValue("");
  await card.getByLabel("Name", { exact: true }).fill("Reispfanne");
  await card.getByLabel("Portionen").fill("4");
  await card.getByLabel("Zeit in Minuten").fill("40");
  await save(card).click();

  await expect(
    card.getByRole("heading", { name: "Reispfanne", level: 1 }),
  ).toBeVisible();
  await expect(card.getByText("4 Portionen", { exact: true })).toBeVisible();
  await expect(card.getByText("40 Min.", { exact: true })).toBeVisible();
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
  await expect(card.getByText("4 Portionen", { exact: true })).toBeVisible();

  // Both values are optional: cleared, they are gone again.
  await editHead(page).click();
  await card.getByLabel("Portionen").fill("");
  await card.getByLabel("Zeit in Minuten").fill("");
  await save(card).click();
  await expect(editHead(page)).toBeFocused();
  await expect(card.getByText(/Portion|Min\./)).toHaveCount(0);
});

test("head card: values out of range and an empty name are refused in the card, the input stays; cancel discards and refocuses the edit button", async ({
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

  await card.getByLabel("Name", { exact: true }).fill("");
  await save(card).click();
  await expect(card.locator("#head-name-error")).toBeVisible();
  await cancel(card).click();
  await expect(
    card.getByRole("heading", { name: "Paprikareis", level: 1 }),
  ).toBeVisible();
  await expect(editHead(page)).toBeFocused();
  await editHead(page).click();
  await expect(card.getByLabel("Name", { exact: true })).toHaveValue(
    "Paprikareis",
  );
});

test("ingredients: change, add and remove; save sends 'amount unit' and the view shows it, focus returns", async ({
  page,
}) => {
  const url = await prepare(page);
  const puts = trackPuts(page);
  await editIngredients(page).click();
  await expect(page).toHaveURL(url);
  const card = ingredients(page);
  await quantityField(card, "Reis").fill("1,5");
  await unitField(card, "Reis").fill("kg");
  // Enter, the "done" key of a phone keyboard, does not save (issue #98).
  await quantityField(card, "Reis").press("Enter");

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
  expect(puts).toHaveLength(0);
  await save(card).click();

  const list = page.locator("ul.ingredients");
  await expect(list.locator("> li").filter({ hasText: "Reis" })).toContainText(
    "1,5 kg",
  );
  await expect(list.locator("> li")).toHaveCount(2);
  await expect(list).toContainText("1 EL");
  await expect(list).not.toContainText("Ei");
  await expect(editIngredients(page)).toBeFocused();
  expect(puts).toHaveLength(1);
  const body = puts[0].postDataJSON();
  expect(body.name).toBe("Paprikareis");
  expect(body.instructions).toBe("Reis kochen.\nPaprika schneiden.");
  expect(
    body.ingredients.map((i: { quantity?: string }) => i.quantity),
  ).toEqual(["1,5 kg", "1 EL"]);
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

test("preparation: step numbers follow the typed lines, save sends the text, the view shows numbered steps, focus returns", async ({
  page,
}) => {
  const url = await prepare(page);
  const puts = trackPuts(page);
  await editPreparation(page).click();
  await expect(page).toHaveURL(url);
  const card = preparation(page);
  await expect(text(card)).toHaveValue("Reis kochen.\nPaprika schneiden.");
  await expect(
    card.getByText("Jede Zeile wird ein nummerierter Schritt.", {
      exact: true,
    }),
  ).toBeVisible();
  // The numbers at the field replace the list while editing; empty lines have none.
  await expect(card.locator("ol.steps")).toHaveCount(0);
  const numbers = card.locator("[data-testid='line-numbers']");
  await expect(numbers).toHaveText(/^\s*1\s*2\s*$/);
  await text(card).fill("Erst.\n\n  Dann.  \nZuletzt.");
  await expect(numbers).toHaveText(/^\s*1\s*2\s*3\s*$/);

  await save(card).click();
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

test("preparation: empty text is refused in the card; a connection error keeps the input, a retry saves", async ({
  page,
}) => {
  await prepare(page);
  await editPreparation(page).click();
  const card = preparation(page);
  await text(card).fill("");
  await save(card).click();
  await expect(card.locator("#preparation-text-error")).toBeVisible();
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(save(card)).toBeVisible();

  await text(card).fill("Neuer Text.");
  const handler = (route: Route) =>
    route.request().method() === "PUT"
      ? route.abort("failed")
      : route.fallback();
  await page.route("**/api/recipes/*", handler);
  await save(card).click();
  await expect(card.locator("#preparation-text-error")).toHaveCount(0);
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(text(card)).toHaveValue("Neuer Text.");
  await page.unroute("**/api/recipes/*", handler);
  await save(card).click();
  await expect(page.locator("ol.steps > li")).toHaveText([/Neuer Text\./]);
});

test("two open sections: each saves on its own and announces it, the other keeps its input", async ({
  page,
}) => {
  await prepare(page);
  const puts = trackPuts(page);
  const status = page.getByRole("status").filter({ hasText: "gespeichert" });
  await editIngredients(page).click();
  await editPreparation(page).click();
  await quantityField(ingredients(page), "Reis").fill("300");
  await text(preparation(page)).fill("Neu und unfertig.");

  await save(ingredients(page)).click();
  await expect(status).toHaveText("Zutaten gespeichert");
  await expect(editIngredients(page)).toBeFocused();
  // Ingredients saved with the saved preparation; the open preparation keeps its text.
  expect(puts).toHaveLength(1);
  expect(puts[0].postDataJSON().instructions).toBe(
    "Reis kochen.\nPaprika schneiden.",
  );
  expect(puts[0].postDataJSON().ingredients[1].quantity).toBe("300 g");
  await expect(text(preparation(page))).toHaveValue("Neu und unfertig.");

  await save(preparation(page)).click();
  await expect(status).toHaveText("Zubereitung gespeichert");
  await expect(editPreparation(page)).toBeFocused();
  expect(puts).toHaveLength(2);
  expect(puts[1].postDataJSON().instructions).toBe("Neu und unfertig.");
  // The second save carries the ingredients saved before.
  expect(puts[1].postDataJSON().ingredients[1].quantity).toBe("300 g");
});

test("offline: the edit buttons are not usable, saving is not possible, the input stays", async ({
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
  await expect(text(preparation(page))).toHaveValue("Offline getippt.");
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

test("German: axe finds nothing with all sections open", async ({ page }) => {
  await prepare(page);
  await openAll(page);
  await expect(text(preparation(page))).toBeVisible();
  await expectNoAxeViolations(page);
});

test("English: labels, hint and chips come from the language file, axe finds nothing with all sections open", async ({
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

  await openAll(page, true);
  await expect(
    page.getByText("Each line becomes a numbered step.", { exact: true }),
  ).toBeVisible();
  const card = ingredients(page);
  // The catalog names follow the language: Reis is Rice.
  await expect(card.getByLabel("Amount for Rice")).toBeVisible();
  await expect(card.getByLabel("Unit for Rice")).toBeVisible();
  await expect(card.getByRole("button", { name: "Remove Rice" })).toBeVisible();
  await expect(
    card.getByRole("combobox", { name: "Ingredient" }),
  ).toHaveAttribute("placeholder", "+ Search ingredient …");
  await expect(card.getByRole("button", { name: "Save" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("all sections open at 320 and 360 px with long names and input: no overlap, no side scroll, targets >= 44 px", async ({
  page,
}) => {
  await prepare(page, LONG_NAMES);
  await openAll(page);
  await head(page)
    .getByLabel("Name", { exact: true })
    .fill(LONG_WORD.slice(0, 100));
  await head(page).getByLabel("Portionen").fill("99");
  await head(page).getByLabel("Zeit in Minuten").fill("1440");
  const card = ingredients(page);
  await quantityField(card, "Ei").fill("12345678");
  await unitField(card, "Ei").fill("Packungen");
  await card
    .getByRole("combobox", { name: "Zutat" })
    .fill(LONG_WORD.slice(0, 100));
  await text(preparation(page)).fill("Ein sehr langer Schritt ".repeat(12));

  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 740 });
    // Leaving the unit field for another field closes its pills at once.
    await text(preparation(page)).focus();
    await expectNoSideScroll(page, `${width}px`);

    for (const section of [head(page), card, preparation(page)]) {
      const frame = await box(section);
      for (const control of await section
        .locator("input:visible, textarea:visible, button:visible")
        .all()) {
        const b = await box(control);
        expect(b.x).toBeGreaterThanOrEqual(frame.x - 1);
        expect(b.x + b.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
        expect(b.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
      }
    }
    for (const [name] of LONG_NAMES) {
      const what = `${width}px ${name}`;
      const [amount, unit, label, remove] = [
        await box(quantityField(card, name)),
        await box(unitField(card, name)),
        await box(ingredientName(card, name)),
        await box(card.getByRole("button", { name: `${name} entfernen` })),
      ];
      expect(unit.x, `${what}: amount left of unit`).toBeGreaterThanOrEqual(
        amount.x + amount.width - 1,
      );
      for (const field of [amount, unit])
        expect(
          field.y,
          `${what}: fields below the name`,
        ).toBeGreaterThanOrEqual(label.y + label.height - 1);
      expect(
        remove.x,
        `${what}: remove right of the name`,
      ).toBeGreaterThanOrEqual(label.x + label.width - 1);
      expect(remove.width, what).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    }
    for (const target of await page
      .locator("main a:visible, main button:visible")
      .all()) {
      expect((await box(target)).height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    }

    await unitField(card, "Ei").focus();
    await expect(
      card.getByRole("button", { name: "Packung", exact: true }),
    ).toBeVisible();
    await expectNoSideScroll(page, `${width}px with the unit pills`);
  }
});

test("320 px at 200 % text: names never letter by letter, nothing overlaps, no side scroll", async ({
  page,
}) => {
  await prepare(page, LONG_NAMES);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await editIngredients(page).click();
  await editPreparation(page).click();
  const card = ingredients(page);
  for (const name of ["Paprikapulver", "Ei"]) {
    const label = await box(ingredientName(card, name));
    const amount = await box(quantityField(card, name));
    const unit = await box(unitField(card, name));
    const remove = await box(
      card.getByRole("button", { name: `${name} entfernen` }),
    );
    expect(amount.y, "amount below the name").toBeGreaterThanOrEqual(
      label.y + label.height - 1,
    );
    expect(unit.x, "unit right of amount").toBeGreaterThanOrEqual(
      amount.x + amount.width - 1,
    );
    expect(remove.y, "remove on the name line").toBeLessThanOrEqual(amount.y);
    expect(label.x + label.width, "name left of remove").toBeLessThanOrEqual(
      remove.x + 1,
    );
    // Not one letter per line: the name box is wide enough for several letters.
    expect(label.width).toBeGreaterThan(3 * 32);
  }
  await expectNoSideScroll(page, "200 % text");
  await unitField(card, "Ei").focus();
  await expect(
    card.getByRole("button", { name: "Packung", exact: true }),
  ).toBeVisible();
  await expectNoSideScroll(page, "200 % text with the unit pills");
});

test("preparation field: long text with and without spaces wraps, at 1280 and 320 px and with 200 % text", async ({
  page,
}) => {
  await prepare(page);
  await editPreparation(page).click();
  const field = text(preparation(page));
  for (const [width, zoom] of [
    [1280, 100],
    [320, 100],
    [320, 200],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate((percent) => {
      document.documentElement.style.fontSize = `${percent}%`;
    }, zoom);
    for (const [label, long] of [
      ["without spaces", LONG_WORD],
      ["with spaces", "Ein sehr langer Schritt mit vielen Wörtern ".repeat(12)],
    ] as const) {
      const what = `${width}px, ${zoom} % text, ${label}`;
      await field.fill(long);
      const m = await field.evaluate((el) => ({
        scroll: el.scrollWidth,
        client: el.clientWidth,
      }));
      expect(m.scroll, `${what}: text field`).toBeLessThanOrEqual(m.client);
      await expectNoSideScroll(page, what);
    }
  }
});
