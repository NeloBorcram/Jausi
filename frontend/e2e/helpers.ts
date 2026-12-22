import { expect, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

export const PASSWORD = "e2e-Passwort-123";

export function uniqueEmail(): string {
  return `e2e-${randomUUID()}@example.org`;
}

/**
 * Opens the registration page through the link below the login form. A direct request for /register
 * is covered by a separate test (see e2e/account.spec.ts).
 */
export async function openRegister(page: Page): Promise<void> {
  await page.goto("/login");
  await page
    .getByRole("link", { name: "Noch kein Konto? Jetzt anlegen" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Konto anlegen" }),
  ).toBeVisible();
}

export async function register(page: Page, email: string): Promise<void> {
  await openRegister(page);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
}

/** Types the exact name into an ingredient input and confirms it with Enter. */
export async function addIngredient(page: Page, name: string): Promise<void> {
  const input = page.getByRole("combobox", { name: "Zutat" });
  await input.fill(name);
  await page.getByRole("option", { name, exact: true }).first().waitFor();
  await input.press("Enter");
}

/** The tick of a pantry row: checked while the ingredient is there, unchecked when used up. */
export function pantryTick(page: Page, name: string): Locator {
  return page
    .getByRole("group", { name: "Zutaten im Vorrat" })
    .getByRole("checkbox", { name, exact: true });
}

/**
 * Marks pantry ingredients as used up through the API and reloads, so no undo offer is open.
 * Only used-up rows have a remove button.
 */
export async function useUp(page: Page, names: string[]): Promise<void> {
  // The adds before must have arrived.
  for (const name of names) await expect(pantryTick(page, name)).toBeChecked();
  const items = (await (await page.request.get("/api/pantry")).json()) as {
    ingredientId: number;
    name: string;
  }[];
  for (const { ingredientId, name } of items) {
    if (!names.includes(name)) continue;
    const put = await page.request.put(`/api/pantry/${ingredientId}/used-up`, {
      headers: await xsrf(page),
    });
    expect(put.ok(), `use up ${name}`).toBe(true);
  }
  await page.reload();
  for (const name of names)
    await expect(pantryTick(page, name)).not.toBeChecked();
}

/**
 * A remove button shows only a trash icon, in a visible frame of at least 44 x 44 px.
 * Its accessible name comes from the label, the icon is hidden from screen readers.
 */
export async function expectTrashButton(button: Locator): Promise<void> {
  await expect(button).toHaveText("");
  const icon = button.locator("svg");
  await expect(icon).toHaveCount(1);
  await expect(icon).toBeVisible();
  await expect(
    button.locator('svg[aria-hidden="true"], [aria-hidden="true"] svg'),
  ).toHaveCount(1);
  const box = (await button.boundingBox())!;
  expect(box.width, "button width").toBeGreaterThanOrEqual(44);
  expect(box.height, "button height").toBeGreaterThanOrEqual(44);
  const frame = await button.evaluate((el) => {
    const style = getComputedStyle(el);
    return ["top", "right", "bottom", "left"].map((side) => ({
      width: parseFloat(style.getPropertyValue(`border-${side}-width`)),
      style: style.getPropertyValue(`border-${side}-style`),
      color: style.getPropertyValue(`border-${side}-color`),
    }));
  });
  for (const side of frame) {
    expect(side.width, "frame width").toBeGreaterThanOrEqual(1);
    expect(side.style, "frame style").not.toBe("none");
    expect(side.color, "frame color").not.toBe("rgba(0, 0, 0, 0)");
  }
}

/** The offline badge in the page header (US-30). */
export function offlineBadge(page: Page, lang: "de" | "en" = "de") {
  return page.getByRole("banner").getByRole("button", {
    name:
      lang === "de"
        ? "Offline – nur lesen. Erklärung anzeigen"
        : "Offline – read only. Show explanation",
  });
}

/**
 * The server is back: skips the wait for the next automatic probe (5 to 30 s) and waits until
 * the badge is gone. Needs page.clock.install() before the page was opened.
 */
export async function reconnected(page: Page): Promise<void> {
  await expect(async () => {
    if ((await offlineBadge(page).count()) > 0)
      await page.clock.fastForward(30_000);
    await expect(offlineBadge(page)).toHaveCount(0, { timeout: 2000 });
  }).toPass({ timeout: 20_000 });
}

/**
 * The open offline popover (#159). Since #164 the badge also has a hidden
 * description with the same explanation, so texts of the popover are searched in here.
 * Matches by role attribute, so a closed popover counts as absent (hidden).
 */
export function offlinePopover(page: Page) {
  return page.locator('[role="note"]');
}

/** Accessible names of the language button in the header (#199). */
export const LANGUAGE_BUTTON = {
  de: "DE – Sprache: Deutsch",
  en: "EN – Language: English",
} as const;

/** The language button in the header (#199): a disclosure button, not role=menu. */
export function languageButton(page: Page): Locator {
  return page.getByRole("banner").getByRole("button", {
    name: new RegExp(`^(${LANGUAGE_BUTTON.de}|${LANGUAGE_BUTTON.en})$`),
  });
}

/** The list the language button controls, found through its aria-controls. */
export async function languageMenu(page: Page): Promise<Locator> {
  const id = await languageButton(page).getAttribute("aria-controls");
  expect(id, "aria-controls of the language button").toBeTruthy();
  return page.locator(`[id="${id}"]`);
}

/** One entry of the open language list, labelled in its own language. */
export async function languageOption(
  page: Page,
  name: "Deutsch" | "English",
): Promise<Locator> {
  const menu = await languageMenu(page);
  return menu
    .getByRole("link", { name, exact: true })
    .or(menu.getByRole("button", { name, exact: true }));
}

/** Chooses a language through the header button (#199). */
export async function chooseLanguage(
  page: Page,
  name: "Deutsch" | "English",
): Promise<void> {
  await languageButton(page).click();
  await (await languageOption(page, name)).click();
}

/** Accessible names of the floating round back button per target word (replaces the header chip). */
export const HEADER_BACK_LABEL = {
  Rezepte: "Zurück zu Rezepte",
  Rezept: "Zurück zum Rezept",
  Recipes: "Back to Recipes",
  Recipe: "Back to recipe",
  Konto: "Zurück zu Konto",
  Account: "Back to Account",
} as const;

/**
 * The floating round back button (icon only, below the header, not in it). Its accessible
 * name names the target, e.g. "Zurück zu Rezepte", and tells it apart from the main
 * navigation link "Rezepte".
 */
export function headerBack(
  page: Page,
  visible: keyof typeof HEADER_BACK_LABEL,
): Locator {
  return page.getByRole("link", {
    name: HEADER_BACK_LABEL[visible],
    exact: true,
  });
}

/** The avatar button in the header that opens the account menu (#173). */
export function accountMenuButton(page: Page, lang: "de" | "en" = "de") {
  return page.getByRole("banner").getByRole("button", {
    name: lang === "de" ? "Konto-Menü" : "Account menu",
    exact: true,
  });
}

/** Opens the account menu and chooses "Konto" / "Account": ends on /account. */
export async function openAccountPage(
  page: Page,
  lang: "de" | "en" = "de",
): Promise<void> {
  await accountMenuButton(page, lang).click();
  const id = await accountMenuButton(page, lang).getAttribute("aria-controls");
  await page
    .locator(`[id="${id}"]`)
    .getByRole("link", {
      name: lang === "de" ? "Konto" : "Account",
      exact: true,
    })
    .click();
  await page.waitForURL(/\/account$/);
}

/**
 * Starts deleting the account from the account page: opens the danger zone
 * ("Konto löschen …") and chooses "Konto endgültig löschen", which shows the
 * password step. Ends there, so the caller fills in the password.
 */
export async function startAccountDeletion(
  page: Page,
  lang: "de" | "en" = "de",
): Promise<void> {
  await page
    .getByRole("button", {
      name: lang === "de" ? "Konto löschen …" : "Delete account …",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", {
      name:
        lang === "de"
          ? "Konto endgültig löschen"
          : "Delete account permanently",
      exact: true,
    })
    .click();
}

/** One avatar choice of #174 (v3): API code, names and sayings per language. */
export const AVATAR_CHOICES = [
  {
    code: "moehrchen",
    de: ["Möhrchen", "Die Hauptfigur der Familie."],
    en: ["Möhrchen", "The star of the family."],
  },
  {
    code: "broc",
    de: ["Broc", "Frisch und gesund."],
    en: ["Broc", "Fresh and healthy."],
  },
  {
    code: "apfi",
    de: ["Apfi", "Voller Energie."],
    en: ["Apfi", "Full of energy."],
  },
  {
    code: "semmi",
    de: ["Semmi", "Die klassische Jause."],
    en: ["Semmi", "The classic snack."],
  },
  {
    code: "kaesi",
    de: ["Käsi", "Verspielt und gemütlich."],
    en: ["Käsi", "Playful and cozy."],
  },
  {
    code: "banani",
    de: ["Banani", "Sportlich unterwegs."],
    en: ["Banani", "Always on the move."],
  },
  {
    code: "brezi",
    de: ["Brezi", "Traditionell und frisch gebacken."],
    en: ["Brezi", "Traditional and freshly baked."],
  },
  {
    code: "peri",
    de: ["Peri", "Sanft und saftig."],
    en: ["Peri", "Gentle and juicy."],
  },
  {
    code: "beeri",
    de: ["Beeri", "Klein, aber oho."],
    en: ["Beeri", "Small but mighty."],
  },
  {
    code: null,
    de: ["Initiale", "Dein Anfangsbuchstabe."],
    en: ["Initial", "Your first letter."],
  },
] as const;

/** Fixed texts of the avatar page (#174 v3, section 3). */
export const AVATAR_UI = {
  de: {
    h1: "Wähle deinen Avatar",
    group: "Avatar",
    cancel: "Abbrechen",
    apply: "Übernehmen",
    open: "Avatar ändern",
    saved: "Avatar gespeichert",
    offline: "Offline: Du kannst wählen, aber erst online übernehmen.",
    failed: "Avatar konnte nicht gespeichert werden. Bitte erneut versuchen.",
    menu: "Konto-Menü",
  },
  en: {
    h1: "Choose your avatar",
    group: "Avatar",
    cancel: "Cancel",
    apply: "Apply",
    open: "Change avatar",
    saved: "Avatar saved",
    offline:
      "Offline: You can pick, but you can only apply it when you’re back online.",
    failed: "Your avatar couldn’t be saved. Please try again.",
    menu: "Account menu",
  },
} as const;

export type Box = { x: number; y: number; width: number; height: number };

/** Goes to the account page and opens the avatar page through "Avatar ändern". */
export async function openAvatarPage(
  page: Page,
  lang: "de" | "en" = "de",
): Promise<void> {
  await page.goto("/account");
  await page
    .getByRole("main")
    .getByRole("button", { name: AVATAR_UI[lang].open, exact: true })
    .or(
      page
        .getByRole("main")
        .getByRole("link", { name: AVATAR_UI[lang].open, exact: true }),
    )
    .click();
  await expect(page).toHaveURL(/\/account\/avatar$/);
  await expect(
    page.getByRole("heading", { level: 1, name: AVATAR_UI[lang].h1 }),
  ).toBeVisible();
}

/** The choice group: role radiogroup, or a fieldset with the legend "Avatar". */
export function avatarGroup(page: Page): Locator {
  return page
    .getByRole("main")
    .getByRole("radiogroup", { name: "Avatar", exact: true })
    .or(
      page
        .getByRole("main")
        .getByRole("group", { name: "Avatar", exact: true }),
    );
}

export function avatarRadio(page: Page, name: string): Locator {
  return page.getByRole("main").getByRole("radio", { name, exact: true });
}

export function applyButton(page: Page, lang: "de" | "en" = "de"): Locator {
  return page
    .getByRole("main")
    .getByRole("button", { name: AVATAR_UI[lang].apply, exact: true });
}

export function cancelButton(page: Page, lang: "de" | "en" = "de"): Locator {
  return page
    .getByRole("main")
    .getByRole("button", { name: AVATAR_UI[lang].cancel, exact: true })
    .or(
      page
        .getByRole("main")
        .getByRole("link", { name: AVATAR_UI[lang].cancel, exact: true }),
    );
}

/** The tile (label or the radio itself) that a person points at. */
export async function tileBox(radio: Locator): Promise<Box> {
  return radio.evaluate((el) => {
    const id = el.getAttribute("id");
    const label =
      (id ? document.querySelector(`label[for="${id}"]`) : null) ??
      el.closest("label");
    const r = (label ?? el).getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
}

/** Chooses a figure with the real mouse: move to the tile centre, then click there. */
export async function pickWithMouse(page: Page, name: string): Promise<void> {
  const radio = avatarRadio(page, name);
  await radio.evaluate((el) => {
    const id = el.getAttribute("id");
    const label =
      (id ? document.querySelector(`label[for="${id}"]`) : null) ??
      el.closest("label");
    (label ?? el).scrollIntoView({ block: "center" });
  });
  const box = await tileBox(radio);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  await expect(radio).toBeChecked();
}

/** PUT /api/account/avatar requests seen so far (live array). */
export function trackAvatarPuts(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/account/avatar") && r.method() === "PUT")
      seen.push(r.postData() ?? "");
  });
  return seen;
}

/**
 * A visible text outside the choice group (the preview's name or saying), with its box and
 * type. Null when no such element is shown.
 */
export async function previewText(page: Page, text: string) {
  return page.getByRole("main").evaluate((main, wanted) => {
    for (const el of main.querySelectorAll("*")) {
      if (el.children.length > 0 || el.textContent?.trim() !== wanted) continue;
      if (el.closest('[role="radiogroup"], fieldset, label')) continue;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if (r.width <= 2 || r.height <= 2 || s.visibility === "hidden") continue;
      let bg = "rgb(255, 255, 255)";
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor;
        if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") {
          bg = c;
          break;
        }
      }
      return {
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        fontSize: parseFloat(s.fontSize),
        fontWeight: parseInt(s.fontWeight, 10),
        lineHeight: parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.2,
        color: s.color,
        bg,
        ellipsis: s.textOverflow === "ellipsis",
        cut: el.scrollWidth > el.clientWidth,
        liveAncestor: !!el.closest(
          '[aria-live], [role="status"], [role="alert"]',
        ),
      };
    }
    return null;
  }, text);
}

/** The big preview circle (4 px border) outside the choice group, with its picture. */
export async function previewCircle(page: Page) {
  return page.getByRole("main").evaluate((main) => {
    for (const el of main.querySelectorAll("*")) {
      if (el.closest('[role="radiogroup"], fieldset, label')) continue;
      const s = getComputedStyle(el);
      if (s.borderTopWidth !== "4px" || s.borderTopStyle !== "solid") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 100 || Math.abs(r.width - r.height) > 1) continue;
      const img = el.querySelector("img");
      const ir = img?.getBoundingClientRect();
      return {
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        borderColor: s.borderTopColor,
        radius: s.borderTopLeftRadius,
        text: el.textContent?.trim() ?? "",
        img: img
          ? {
              src: img.getAttribute("src") ?? "",
              alt: img.getAttribute("alt"),
              widthAttr: img.getAttribute("width"),
              heightAttr: img.getAttribute("height"),
              width: ir!.width,
              naturalWidth: img.naturalWidth,
            }
          : null,
      };
    }
    return null;
  });
}

/**
 * Opens the full recipe form at /recipes/:id/edit from a recipe page. The recipe page edits
 * per section in place (#241), so the old form page is no longer linked and is reached by URL.
 */
export async function openEditPage(page: Page): Promise<void> {
  // The recipe page is reached first (a save just before may still be on its way).
  await page.waitForURL(/\/recipes\/\d+\/?$/);
  const url = new URL(page.url());
  await page.goto(`${url.pathname.replace(/\/$/, "")}/edit`);
}

/** The XSRF header for requests made with page.request, from the cookie of the signed-in page. */
export async function xsrf(page: Page): Promise<Record<string, string>> {
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "XSRF-TOKEN",
  );
  return cookie ? { "X-XSRF-TOKEN": decodeURIComponent(cookie.value) } : {};
}

/** Waits until the service worker controls the page (reloads once if it does not yet). */
export async function waitForServiceWorker(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (await page.evaluate(() => navigator.serviceWorker.controller === null)) {
    await page.reload();
  }
  await expect
    .poll(() =>
      page.evaluate(() => navigator.serviceWorker.controller !== null),
    )
    .toBe(true);
}

/** The main navigation of the header (German UI). */
export function mainNav(page: Page) {
  return page.getByRole("navigation", { name: "Hauptnavigation" });
}

/** Creates a recipe through the form and returns its path; the user must be signed in. */
export async function createRecipe(
  page: Page,
  name: string,
  ingredients: string[],
): Promise<string> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  for (const ingredient of ingredients) await addIngredient(page, ingredient);
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return new URL(page.url()).pathname;
}
