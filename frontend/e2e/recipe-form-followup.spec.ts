import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";

// Recipe form follow-ups: (1) no message stays in the old language after a language
// switch, (2) the cancel link is at least 44 px high (NFR-01).

const NAME = (page: Page) => page.getByLabel("Name", { exact: true });
const NAME_EN = (page: Page) => page.getByLabel("Name", { exact: true });

test("language switch removes the 'added' status and keeps the input", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await NAME(page).fill("Eierreis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await addIngredient(page, "Reis");
  const status = page.getByRole("main").getByRole("status");
  await expect(status).toContainText("hinzugefügt");

  await chooseLanguage(page, "English");
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();

  await expect(page.getByText("hinzugefügt")).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText(/hinzugefügt/);
  await expect(NAME_EN(page)).toHaveValue("Eierreis");
  await expect(
    page.getByRole("textbox", { name: "Preparation", exact: true }),
  ).toHaveValue("Alles in die Pfanne.");
});

test("language switch removes the 'already in the recipe' status", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await NAME(page).fill("Eierreis");
  await addIngredient(page, "Reis");
  await addIngredient(page, "Reis");
  await expect(page.getByText("steht schon im Rezept")).toBeVisible();

  await chooseLanguage(page, "English");
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();

  await expect(page.getByText("steht schon im Rezept")).toHaveCount(0);
  await expect(NAME_EN(page)).toHaveValue("Eierreis");
});

test("language switch after saving with an empty title: no old message, input kept", async ({
  page,
}) => {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Alles in die Pfanne.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.locator("#recipe-name-error")).toContainText("Name");

  await chooseLanguage(page, "English");
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();

  await expect(page.getByRole("main")).not.toContainText(/Bitte ausfüllen/);
  await expect(
    page.getByRole("textbox", { name: "Preparation", exact: true }),
  ).toHaveValue("Alles in die Pfanne.");
});

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];
const CANCEL = { de: "Abbrechen", en: "Cancel" } as const;

async function cancelHeights(page: Page, label: string): Promise<number[]> {
  const link = page.getByRole("link", { name: label, exact: true });
  await expect(link).toBeVisible();
  const heights: number[] = [];
  for (const size of ["100%", "200%"]) {
    await page.evaluate((s) => {
      document.documentElement.style.fontSize = s;
    }, size);
    heights.push((await link.boundingBox())!.height);
  }
  return heights;
}

for (const where of ["new", "edit"] as const) {
  test(`cancel link of the ${where} form is at least 44 px high`, async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.goto("/recipes/new");
    if (where === "edit") {
      await NAME(page).fill("Brot");
      await addIngredient(page, "Reis");
      await page
        .getByRole("textbox", { name: "Zubereitung", exact: true })
        .fill("Backen.");
      await page.getByRole("button", { name: "Speichern" }).click();
      await page.getByRole("link", { name: "Zutaten bearbeiten" }).click();
      await expect(page).toHaveURL(/\/edit$/);
    }
    const url = page.url();
    for (const lang of ["de", "en"] as const) {
      if (lang === "en") await chooseLanguage(page, "English");
      for (const size of VIEWPORTS) {
        await page.setViewportSize(size);
        const heights = await cancelHeights(page, CANCEL[lang]);
        for (const [i, h] of heights.entries()) {
          console.log(
            `${where} ${lang} ${size.width}px font ${i ? "200%" : "100%"}: ${h}`,
          );
          expect
            .soft(h, `${where} ${lang} ${size.width}px ${i ? "200%" : "100%"}`)
            .toBeGreaterThanOrEqual(44);
        }
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "";
        });
      }
    }
    expect(page.url()).toBe(url);
  });
}
