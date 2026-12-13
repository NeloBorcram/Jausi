import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";

// "Cancel" on the recipe forms looks like a secondary button, like "Cancel" on the avatar
// page: border, filled background, rounded, at least 44 px high, as high as "Save", with a
// visible keyboard focus. Behaviour (back, leave dialog) stays as it is.

type Lang = "de" | "en";
const TEXT = {
  de: {
    cancel: "Abbrechen",
    save: "Speichern",
    name: "Name",
    keep: "Weiter bearbeiten",
  },
  en: { cancel: "Cancel", save: "Save", name: "Name", keep: "Keep editing" },
};
const SIZES = [
  { label: "phone 360", width: 360, height: 740 },
  { label: "desktop", width: 1280, height: 800 },
];

function cancelOf(page: Page, lang: Lang): Locator {
  return page
    .locator(".recipe-form-buttons")
    .getByText(TEXT[lang].cancel, { exact: true });
}

async function openCreate(page: Page, lang: Lang) {
  await register(page, uniqueEmail());
  if (lang === "en") await chooseLanguage(page, "English");
  await page.goto("/recipes/new");
  await expect(cancelOf(page, lang)).toBeVisible();
}

async function openEdit(page: Page, lang: Lang) {
  // The recipe is created in German (the ingredient helper is German); the language
  // is switched afterwards.
  await openCreate(page, "de");
  await page.getByLabel("Name", { exact: true }).fill("Brot");
  await addIngredient(page, "Sonnenblumenkerne");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Backen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  if (lang === "en") await chooseLanguage(page, "English");
  await page
    .getByRole("link", {
      name: lang === "de" ? "Zutaten bearbeiten" : "Edit ingredients",
    })
    .click();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(cancelOf(page, lang)).toBeVisible();
}

async function expectButtonLook(page: Page, lang: Lang) {
  const cancel = cancelOf(page, lang);
  const save = page.getByRole("button", { name: TEXT[lang].save });
  const style = await cancel.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      bg: s.backgroundColor,
      borderWidth: parseFloat(s.borderTopWidth),
      borderStyle: s.borderTopStyle,
      radius: parseFloat(s.borderTopLeftRadius),
    };
  });
  expect(style.bg).not.toBe("rgba(0, 0, 0, 0)");
  expect(style.borderStyle).not.toBe("none");
  expect(style.borderWidth).toBeGreaterThanOrEqual(1);
  expect(style.radius).toBeGreaterThan(8);
  const [c, s] = [await cancel.boundingBox(), await save.boundingBox()];
  expect(c!.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(c!.height - s!.height)).toBeLessThanOrEqual(1);
  // Keyboard focus is visible.
  await cancel.focus();
  const outline = await cancel.evaluate((el) => {
    const s = getComputedStyle(el);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
  expect(outline.style).not.toBe("none");
  expect(outline.width).toBeGreaterThanOrEqual(2);
}

for (const lang of ["de", "en"] as Lang[]) {
  for (const size of SIZES) {
    test.describe(`${lang}, ${size.label}`, () => {
      test.use({ viewport: { width: size.width, height: size.height } });

      test("Cancel on the create form looks like a button", async ({
        page,
      }) => {
        await openCreate(page, lang);
        await expectButtonLook(page, lang);
      });

      test("Cancel on the edit form looks like a button", async ({ page }) => {
        await openEdit(page, lang);
        await expectButtonLook(page, lang);
      });
    });
  }
}

test("Cancel without changes goes back to the archive", async ({ page }) => {
  await openCreate(page, "de");
  await cancelOf(page, "de").click();
  await expect(page).toHaveURL(/\/archive$|\/recipes$/);
});

test("Cancel with unsaved changes asks first and can be kept", async ({
  page,
}) => {
  await openCreate(page, "de");
  await page.getByLabel("Name", { exact: true }).fill("Brot");
  await cancelOf(page, "de").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: TEXT.de.keep }).click();
  await expect(page).toHaveURL(/\/recipes\/new$/);
});

test("Cancel on the edit form returns to the recipe", async ({ page }) => {
  await openEdit(page, "de");
  await cancelOf(page, "de").click();
  await expect(page).not.toHaveURL(/\/edit$/);
});
