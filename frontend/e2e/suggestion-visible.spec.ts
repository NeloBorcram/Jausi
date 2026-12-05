import { expect, test } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// US-13 on little height (on-screen keyboard): opening the suggestions of the recipe form
// scrolls the list into view above the bottom navigation.

test.use({ viewport: { width: 360, height: 400 } });

for (const place of ["as opened", "field low on the screen"] as const) {
  test(`recipe form at 360x400, ${place}: the list is fully visible above the navigation`, async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.goto("/recipes/new");
    const field = page.getByRole("combobox", { name: "Zutat" });
    await expect(field).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
    if (place === "field low on the screen") {
      const navTop = (await nav.boundingBox())!.y;
      await field.evaluate((element, bottom) => {
        window.scrollBy(0, element.getBoundingClientRect().bottom - bottom);
      }, navTop - 4);
    }
    await field.focus();

    await page.keyboard.type("to");

    const list = page.getByRole("listbox");
    await expect(list).toBeVisible();
    await expect
      .poll(async () => {
        const box = (await list.boundingBox())!;
        const navTop = (await nav.boundingBox())!.y;
        return Math.round(box.y + box.height - navTop);
      }, "pixels of the list below the top of the navigation")
      .toBeLessThanOrEqual(0);
    await expect(list).toBeInViewport({ ratio: 1 });
    await expect(field).toBeInViewport({ ratio: 1 });
  });
}
