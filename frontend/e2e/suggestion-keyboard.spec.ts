import { expect, test, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// Issue #196, WAI-ARIA combobox pattern: after typing no suggestion is active,
// ArrowDown activates the first one (not the second) and Enter takes the active one.

const field = (page: Page) => page.getByRole("combobox", { name: "Zutat" });
const options = (page: Page) => page.getByRole("listbox").getByRole("option");
const selected = (page: Page) =>
  page.getByRole("listbox").getByRole("option", { selected: true });

async function type(page: Page, text: string, first: string): Promise<void> {
  await field(page).fill(text);
  await expect(options(page).first()).toHaveText(first);
}

const added = (page: Page, name: string) =>
  page
    .getByRole("status")
    .filter({ hasText: new RegExp(`^\\s*${name} hinzugefügt`) });

// The field is the same component on the pantry and in the recipe form.
test("arrow keys, Enter and Escape choose from the suggestions", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await type(page, "tom", "Tomate");
  await expect(selected(page)).toHaveCount(0);
  await expect(field(page)).not.toHaveAttribute("aria-activedescendant", /.+/);

  await field(page).press("ArrowDown");
  await expect(selected(page)).toHaveText("Tomate");
  await field(page).press("ArrowDown");
  const second = options(page).nth(1);
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(field(page)).toHaveAttribute(
    "aria-activedescendant",
    (await second.getAttribute("id"))!,
  );
  await field(page).press("ArrowUp");
  await expect(selected(page)).toHaveText("Tomate");

  // Escape closes the list and keeps the text; ArrowDown opens it again.
  await field(page).press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await field(page).press("ArrowDown");
  await expect(selected(page)).toHaveText("Tomate");
  await expect(field(page)).toHaveValue("tom");

  // ArrowUp from nothing goes to the last one.
  await field(page).press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await field(page).fill("to");
  await field(page).fill("tom");
  await expect(options(page).first()).toHaveText("Tomate");
  await field(page).press("ArrowUp");
  await expect(options(page).last()).toHaveAttribute("aria-selected", "true");

  // „Apfel“, ArrowDown, Enter takes „Apfel“, not the next one „Granatapfel“.
  await type(page, "Apfel", "Apfel");
  await field(page).press("ArrowDown");
  await expect(selected(page)).toHaveText("Apfel");
  await field(page).press("Enter");
  await expect(added(page, "Apfel")).toBeVisible();
  await expect(added(page, "Granatapfel")).toHaveCount(0);
  await expect(field(page)).toHaveValue("");
});
