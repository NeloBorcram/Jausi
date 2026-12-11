import { expect, test, type Page } from "@playwright/test";
import { addIngredient, openRegister, register, uniqueEmail } from "./helpers";

// UX findings 5, 6, 8, 9: recipe form errors, leave warning, ingredient input feedback.

async function openCreateForm(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
}

/** The app must not use native confirm(): fail the test if one opens. */
function forbidNativeConfirm(page: Page): void {
  page.on("dialog", (dialog) => {
    if (dialog.type() === "confirm") {
      throw new Error("window.confirm must not be used");
    }
  });
}

test.describe("recipe form errors (finding 6)", () => {
  test("a failed save focuses the first field with an error and links the message", async ({
    page,
  }) => {
    await openCreateForm(page);
    await page.getByRole("button", { name: "Speichern" }).click();

    const name = page.getByLabel("Name", { exact: true });
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute("aria-invalid", "true");
    const describedBy = await name.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(page.locator(`#${describedBy}`)).toContainText(
      "Bitte ausfüllen",
    );

    const instructions = page.getByRole("textbox", {
      name: "Zubereitung",
      exact: true,
    });
    await expect(instructions).toHaveAttribute("aria-invalid", "true");
    expect(await instructions.getAttribute("aria-describedby")).toBeTruthy();
  });

  test("the error of a field disappears as soon as that field is edited", async ({
    page,
  }) => {
    await openCreateForm(page);
    await page.getByRole("button", { name: "Speichern" }).click();
    const name = page.getByLabel("Name", { exact: true });
    await expect(name).toHaveAttribute("aria-invalid", "true");
    const instructions = page.getByRole("textbox", {
      name: "Zubereitung",
      exact: true,
    });

    await name.pressSequentially("T");

    await expect(name).not.toHaveAttribute("aria-invalid", "true");
    await expect(name).not.toHaveAttribute("aria-describedby", /.+/);
    // The other field keeps its error.
    await expect(instructions).toHaveAttribute("aria-invalid", "true");
  });
});

test.describe("leaving with unsaved changes (finding 5)", () => {
  test("router navigation asks in an in-page dialog and can be cancelled", async ({
    page,
  }) => {
    forbidNativeConfirm(page);
    await openCreateForm(page);
    await page.getByLabel("Name", { exact: true }).fill("Halbfertig");

    await page.getByRole("link", { name: "Abbrechen" }).click();

    const dialog = page.getByRole("dialog", {
      name: "Ungespeicherte Änderungen",
    });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Weiter bearbeiten" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/recipes\/new/);
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
      "Halbfertig",
    );
  });

  test("confirming the dialog discards the changes and leaves", async ({
    page,
  }) => {
    forbidNativeConfirm(page);
    await openCreateForm(page);
    await page.getByLabel("Name", { exact: true }).fill("Halbfertig");

    await page.getByRole("link", { name: "Abbrechen" }).click();
    await page
      .getByRole("dialog", { name: "Ungespeicherte Änderungen" })
      .getByRole("button", { name: "Verwerfen" })
      .click();

    await expect(page).not.toHaveURL(/\/recipes\/new/);
  });

  test("nothing changed: leaves without a question", async ({ page }) => {
    forbidNativeConfirm(page);
    await openCreateForm(page);

    await page.getByRole("link", { name: "Abbrechen" }).click();

    await expect(page).not.toHaveURL(/\/recipes\/new/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("after saving there is no question", async ({ page }) => {
    forbidNativeConfirm(page);
    await openCreateForm(page);
    await page.getByLabel("Name", { exact: true }).fill("Tomatenreis");
    await addIngredient(page, "Reis");
    await page
      .getByRole("textbox", { name: "Zubereitung", exact: true })
      .fill("Kochen.");
    await page.getByRole("button", { name: "Speichern" }).click();

    await expect(
      page.getByRole("heading", { name: "Tomatenreis", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("closing the tab with unsaved changes triggers beforeunload, a clean form does not", async ({
    page,
  }) => {
    await openCreateForm(page);
    const types: string[] = [];
    page.on("dialog", (dialog) => {
      types.push(dialog.type());
      void dialog.dismiss();
    });

    // Clean form: no dialog.
    await page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      (window as unknown as { __prevented: boolean }).__prevented =
        event.defaultPrevented;
    });
    expect(
      await page.evaluate(
        () => (window as unknown as { __prevented: boolean }).__prevented,
      ),
    ).toBe(false);

    await page.getByLabel("Name", { exact: true }).fill("Halbfertig");
    const prevented = await page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(prevented).toBe(true);
  });
});

test.describe("ingredient input feedback (findings 8, 9)", () => {
  test("recipe form: the field is cleared, keeps focus and announces the addition", async ({
    page,
  }) => {
    await openCreateForm(page);
    const input = page.getByRole("combobox", { name: "Zutat" });

    await input.fill("Tomate");
    await page.getByRole("option", { name: "Tomate", exact: true }).waitFor();
    await input.press("Enter");

    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
    await expect(
      page.getByRole("status").filter({ hasText: "Tomate hinzugefügt" }),
    ).toBeVisible();
  });

  test("pantry: the field is cleared, keeps focus and announces the addition", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const input = page.getByRole("combobox", { name: "Zutat" });

    await input.fill("Tomate");
    await page.getByRole("option", { name: "Tomate", exact: true }).waitFor();
    await input.press("Enter");

    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
    await expect(
      page.getByRole("status").filter({ hasText: "Tomate hinzugefügt" }),
    ).toBeVisible();
  });

  test("pantry: adding an ingredient that is already there says so", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await addIngredient(page, "Tomate");
    const input = page.getByRole("combobox", { name: "Zutat" });

    await input.fill("Tomate");
    await page.getByRole("option", { name: "Tomate", exact: true }).waitFor();
    await input.press("Enter");

    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "Tomate ist schon im Vorrat" }),
    ).toBeVisible();
    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
  });

  test("nothing is selected after typing, ArrowDown selects the first suggestion, Enter takes it (#196)", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const input = page.getByRole("combobox", { name: "Zutat" });

    await input.fill("re");
    const options = page.getByRole("option");
    await options.first().waitFor();
    await expect(page.getByRole("option", { selected: true })).toHaveCount(0);
    expect(await options.count()).toBeLessThanOrEqual(20);

    await input.press("ArrowDown");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    await input.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(options.first()).toHaveAttribute("aria-selected", "false");
    await input.press("ArrowUp");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");

    const first = (await options.first().innerText()).trim();
    await input.press("Enter");

    const list = page.getByRole("group", { name: "Zutaten im Vorrat" });
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list.getByRole("listitem").first()).toContainText(first);
  });

  test("pantry: Enter after a partial name takes the name start, not a later word", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    const input = page.getByRole("combobox", { name: "Zutat" });

    await input.fill("tom");
    await page.getByRole("option", { name: "Tomate", exact: true }).waitFor();
    await input.press("Enter");

    const list = page.getByRole("group", { name: "Zutaten im Vorrat" });
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list.getByRole("listitem").first()).toContainText("Tomate");
    await expect(list.getByRole("listitem").first()).not.toContainText(
      "Getrocknete",
    );
  });
});

// Small findings: password hint above its error, one selected look in the suggestion list.

/** Texts of the suggestions that have the given background colour. */
const optionsWithBackground = (page: Page, colour: string) =>
  page
    .getByRole("option")
    .evaluateAll(
      (options, wanted) =>
        options
          .filter((o) => getComputedStyle(o).backgroundColor === wanted)
          .map((o) => o.textContent!.trim()),
      colour,
    );

/** Opens the suggestions and returns them with the background of the selected row. */
async function openSuggestions(page: Page) {
  await register(page, uniqueEmail());
  const input = page.getByRole("combobox", { name: "Zutat" });
  await input.fill("reis");
  const options = page.getByRole("option");
  await options.nth(2).waitFor();
  // Nothing is selected after typing (#196); ArrowDown selects the first row.
  await input.press("ArrowDown");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  const selected = await options
    .first()
    .evaluate((o) => getComputedStyle(o).backgroundColor);
  const names = (await options.allInnerTexts()).map((name) => name.trim());
  return { input, options, selected, names };
}

test("suggestions: hovering a row selects it alone and Enter takes it", async ({
  page,
}) => {
  const { input, options, selected, names } = await openSuggestions(page);

  await options.nth(1).hover();

  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(options.first()).toHaveAttribute("aria-selected", "false");
  expect(await optionsWithBackground(page, selected)).toEqual([names[1]]);

  await input.press("Enter");
  const rows = page
    .getByRole("group", { name: "Zutaten im Vorrat" })
    .getByRole("listitem");
  await expect(rows).toHaveText([names[1]!]);
});

test("suggestions: arrow keys with the mouse resting on a row leave one selected row", async ({
  page,
}) => {
  const { input, options, selected, names } = await openSuggestions(page);
  await options.nth(1).hover();

  await input.press("ArrowDown");

  await expect(options.nth(2)).toHaveAttribute("aria-selected", "true");
  expect(await optionsWithBackground(page, selected)).toEqual([names[2]]);
});

test("register: the password error starts on its own line below the hint", async ({
  page,
}) => {
  await openRegister(page);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  const hint = page.locator("#register-password-hint");
  const error = page.locator("#register-password-error");
  await expect(error).toBeVisible();

  const hintBox = (await hint.boundingBox())!;
  const errorBox = (await error.boundingBox())!;
  // 1 px tolerance for sub-pixel rounding.
  expect(errorBox.y).toBeGreaterThanOrEqual(hintBox.y + hintBox.height - 1);
});
