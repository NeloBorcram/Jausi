import { expect, test, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// UX findings 5, 6, 8, 9: recipe form errors, leave warning, ingredient input feedback in the
// pantry (the recipe form has the same in style-b-recipe-form.spec.ts).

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

test("a failed save: every error stands below its field and is linked to it, the focus goes to the first, editing a field removes only its own error (finding 6)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await openCreateForm(page);
  const name = page.getByLabel("Name", { exact: true });
  const instructions = page.getByRole("textbox", {
    name: "Zubereitung",
    exact: true,
  });
  await instructions.focus();
  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(name).toBeFocused();
  await expect(name).toBeInViewport();
  for (const [card, field, id] of [
    [page.getByTestId("recipe-head"), name, "recipe-name-error"],
    [
      page.getByRole("region", { name: "Zutaten", exact: true }),
      page.getByRole("combobox", { name: "Zutat" }),
      "recipe-ingredients-error",
    ],
    [
      page.getByRole("region", { name: "Zubereitung", exact: true }),
      instructions,
      "recipe-instructions-error",
    ],
  ] as const) {
    const error = card.locator(`#${id}`);
    await expect(error).toContainText("Bitte ausfüllen");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    const describedBy = (await field.getAttribute("aria-describedby")) ?? "";
    expect(describedBy.split(" ")).toContain(id);
    const f = (await field.boundingBox())!;
    const e = (await error.boundingBox())!;
    expect(e.y, `${id} below field`).toBeGreaterThanOrEqual(f.y + f.height - 1);
  }

  await name.pressSequentially("T");

  await expect(name).not.toHaveAttribute("aria-invalid", "true");
  await expect(name).not.toHaveAttribute("aria-describedby", /.+/);
  // The other field keeps its error.
  await expect(instructions).toHaveAttribute("aria-invalid", "true");
});

test.describe("leaving with unsaved changes (finding 5)", () => {
  test("router navigation asks in an in-page dialog: keep editing keeps the input, discard leaves", async ({
    page,
  }) => {
    forbidNativeConfirm(page);
    await openCreateForm(page);
    const name = page.getByLabel("Name", { exact: true });
    await name.fill("Halbfertig");
    const cancel = page.getByRole("link", { name: "Abbrechen" });
    const dialog = page.getByRole("dialog", {
      name: "Ungespeicherte Änderungen",
    });

    await cancel.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Weiter bearbeiten" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/recipes\/new$/);
    await expect(name).toHaveValue("Halbfertig");

    await cancel.click();
    await dialog.getByRole("button", { name: "Verwerfen" }).click();
    await expect(page).toHaveURL(/\/recipes$/);
  });

  test("nothing changed: leaves without a question", async ({ page }) => {
    forbidNativeConfirm(page);
    await openCreateForm(page);

    await page.getByRole("link", { name: "Abbrechen" }).click();

    await expect(page).toHaveURL(/\/recipes$/);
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
  test("pantry: the field is cleared, keeps focus and announces the addition, or that it is already there", async ({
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

/** Texts of the suggestions that have the given background colour. */
const optionsWithBackground = (page: Page, colour: string) =>
  page
    .getByRole("listbox")
    .getByRole("option")
    .evaluateAll(
      (options, wanted) =>
        options
          .filter((o) => getComputedStyle(o).backgroundColor === wanted)
          .map((o) => o.textContent!.trim()),
      colour,
    );

// The mouse and the arrow keys share one selection: never two highlighted rows.
test("suggestions: hovering a row and the arrow keys leave exactly one selected row, Enter takes it", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  const input = page.getByRole("combobox", { name: "Zutat" });
  await input.fill("reis");
  const options = page.getByRole("listbox").getByRole("option");
  await options.nth(2).waitFor();
  // Nothing is selected after typing (#196); ArrowDown selects the first row.
  await input.press("ArrowDown");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  const selected = await options
    .first()
    .evaluate((o) => getComputedStyle(o).backgroundColor);
  const names = (await options.allInnerTexts()).map((name) => name.trim());

  await options.nth(1).hover();
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(options.first()).toHaveAttribute("aria-selected", "false");
  expect(await optionsWithBackground(page, selected)).toEqual([names[1]]);

  // The mouse rests on the second row.
  await input.press("ArrowDown");
  await expect(options.nth(2)).toHaveAttribute("aria-selected", "true");
  expect(await optionsWithBackground(page, selected)).toEqual([names[2]]);

  await options.first().hover();
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await input.press("Enter");
  const rows = page
    .getByRole("group", { name: "Zutaten im Vorrat" })
    .getByRole("listitem");
  await expect(rows).toHaveText([names[0]!]);
});
