import { expect, test, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// Issue #196, WAI-ARIA combobox pattern: after typing no suggestion is active,
// ArrowDown activates the first one (not the second) and Enter takes the active one.

const field = (page: Page) => page.getByRole("combobox", { name: "Zutat" });
const options = (page: Page) => page.getByRole("listbox").getByRole("option");
const selected = (page: Page) =>
  page.getByRole("listbox").getByRole("option", { selected: true });

async function open(page: Page, view: string): Promise<void> {
  await register(page, uniqueEmail());
  await page.goto(view);
  await expect(field(page)).toBeVisible();
}

async function type(page: Page, text: string, first: string): Promise<void> {
  await field(page).fill(text);
  await expect(options(page).first()).toHaveText(first);
}

const added = (page: Page, name: string) =>
  page
    .getByRole("status")
    .filter({ hasText: new RegExp(`^\\s*${name} hinzugefügt`) });

for (const view of ["/pantry", "/recipes/new"]) {
  test.describe(`keyboard selection on ${view}`, () => {
    test("no suggestion is active after typing", async ({ page }) => {
      await open(page, view);
      await type(page, "tom", "Tomate");

      await expect(selected(page)).toHaveCount(0);
      await expect(field(page)).not.toHaveAttribute(
        "aria-activedescendant",
        /.+/,
      );
    });

    test("„tom“, ArrowDown, Enter takes „Tomate“", async ({ page }) => {
      await open(page, view);
      await type(page, "tom", "Tomate");

      await field(page).press("ArrowDown");
      await expect(selected(page)).toHaveText("Tomate");
      await field(page).press("Enter");

      await expect(added(page, "Tomate")).toBeVisible();
      await expect(field(page)).toHaveValue("");
    });

    test("„Apfel“, ArrowDown, Enter takes „Apfel“, not „Granatapfel“", async ({
      page,
    }) => {
      await open(page, view);
      await type(page, "Apfel", "Apfel");

      await field(page).press("ArrowDown");
      await expect(selected(page)).toHaveText("Apfel");
      await field(page).press("Enter");

      await expect(added(page, "Apfel")).toBeVisible();
      await expect(added(page, "Granatapfel")).toHaveCount(0);
    });

    test("ArrowDown and ArrowUp move one step, ArrowUp from nothing goes to the last", async ({
      page,
    }) => {
      await open(page, view);
      await type(page, "tom", "Tomate");

      await field(page).press("ArrowDown");
      await field(page).press("ArrowDown");
      await expect(options(page).nth(1)).toHaveAttribute(
        "aria-selected",
        "true",
      );
      const second = options(page).nth(1);
      await expect(field(page)).toHaveAttribute(
        "aria-activedescendant",
        (await second.getAttribute("id"))!,
      );
      await field(page).press("ArrowUp");
      await expect(selected(page)).toHaveText("Tomate");

      await field(page).press("Escape");
      await expect(page.getByRole("listbox")).toHaveCount(0);
      await field(page).fill("to");
      await field(page).fill("tom");
      await expect(options(page).first()).toHaveText("Tomate");
      await field(page).press("ArrowUp");
      await expect(options(page).last()).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });
  });
}
