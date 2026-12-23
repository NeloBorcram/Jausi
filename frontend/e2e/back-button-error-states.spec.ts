import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  applyButton,
  headerBack,
  openAvatarPage,
  pickWithMouse,
  register,
  uniqueEmail,
} from "./helpers";

// The floating round back button (44 px, fixed, 72 px from the top) must not cover the
// message, empty or error state of a sub page. On phones the page starts below the button
// (at least 8 px gap); beside the column (1280 px) nothing may overlap it.

const GAP = 8; // message to button
const TOUCH = 0; // any other content: at least below the button
const MISSING = "/recipes/987654321";
const VIEWPORTS = [
  { name: "360", width: 360, big: false },
  { name: "320", width: 320, big: false },
  { name: "320 at 200 % text", width: 320, big: true },
  { name: "1024", width: 1024, big: false },
  { name: "1280", width: 1280, big: false },
] as const;

const fail = (status: number) => ({
  status,
  contentType: "application/json",
  body: "{}",
});

async function createRecipe(page: Page): Promise<string> {
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Fehlerreis");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Fehlerreis", level: 1 }),
  ).toBeVisible();
  return new URL(page.url()).pathname;
}

/** Checks the button against everything visible inside main at all viewports. */
async function expectClear(
  page: Page,
  label: string,
  target: "Rezepte" | "Rezept" | "Konto",
  ready: () => Promise<void>,
  visit: () => Promise<void>,
) {
  for (const v of VIEWPORTS) {
    const where = `${label} @ ${v.name}`;
    await page.setViewportSize({ width: v.width, height: 800 });
    await visit();
    if (v.big)
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
    await ready();
    // Picking and applying scroll the page; measure the page start against the fixed button.
    await page.evaluate(() => window.scrollTo(0, 0));
    const back = headerBack(page, target);
    await expect(back, where).toBeVisible();
    const b = (await back.boundingBox())!;
    const boxes = await page.evaluate(() => {
      const out: {
        message: boolean;
        text: string;
        top: number;
        bottom: number;
        left: number;
        right: number;
      }[] = [];
      const main = document.querySelector("main")!;
      for (const el of main.querySelectorAll("*")) {
        const message =
          el.matches("[role='alert'], p") ||
          el.closest("[role='alert']") !== null;
        const own = [...el.childNodes].some(
          (n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "",
        );
        if (!own) continue;
        const s = getComputedStyle(el);
        if (s.visibility === "hidden" || s.display === "none") continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        out.push({
          message,
          text: (el.textContent ?? "").trim().slice(0, 40),
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
        });
      }
      return out;
    });
    expect(boxes.length, `${where}: some content`).toBeGreaterThan(0);
    for (const t of boxes) {
      if (v.width < 960) {
        expect(
          t.top,
          `${where}: "${t.text}" starts below the button`,
        ).toBeGreaterThanOrEqual(
          b.y + b.height + (t.message ? GAP : TOUCH) - 0.5,
        );
      } else {
        const overlaps =
          t.left < b.x + b.width + GAP &&
          t.right > b.x - GAP &&
          t.top < b.y + b.height + GAP &&
          t.bottom > b.y - GAP;
        expect(overlaps, `${where}: "${t.text}" clear of the button`).toBe(
          false,
        );
      }
    }
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(over, `${where}: no side scroll`).toBe(false);
  }
}

// Not found (finding 20): a card with the text and a 44 px button that leads back.
for (const s of [
  {
    path: MISSING,
    target: "Rezepte",
    text: "Dieses Rezept gibt es nicht (mehr).",
    button: "Zurück zum Archiv",
    url: /\/recipes$/,
  },
  {
    path: `${MISSING}/edit`,
    target: "Rezept",
    text: "Das gibt es nicht (mehr).",
    button: "Zurück",
    url: /\/recipes\/\d+$/,
  },
] as const) {
  test(`${s.path}: a recipe that does not exist (404) says so clear of the button and leads back`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await register(page, uniqueEmail());
    const main = page.getByRole("main");
    const text = main.getByText(s.text);
    const button = main.getByRole("link", { name: s.button, exact: true });
    await expectClear(
      page,
      `404 ${s.path}`,
      s.target,
      async () => {
        await expect(text).toBeVisible();
        if (s.target === "Rezept")
          await expect(
            main.getByRole("alert").filter({ hasText: s.text }),
          ).toBeVisible();
        const box = (await button.boundingBox())!;
        expect(box.height, "button height").toBeGreaterThanOrEqual(44);
        expect(box.width, "button width").toBeGreaterThanOrEqual(44);
      },
      async () => {
        await page.goto(s.path);
      },
    );
    await button.click();
    await expect(page).toHaveURL(s.url);
  });
}

test("detail and edit page: load error (500) shows the message clear of the button, which still leads back", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await register(page, uniqueEmail());
  await page.route(/\/api\/recipes\/\d+$/, (route) =>
    route.request().method() === "GET"
      ? route.fulfill(fail(500))
      : route.fallback(),
  );
  for (const [path, target, url] of [
    [MISSING, "Rezepte", /\/recipes$/],
    [`${MISSING}/edit`, "Rezept", new RegExp(`${MISSING}$`)],
  ] as const) {
    await expectClear(
      page,
      `500 ${path}`,
      target,
      async () => {
        await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
      },
      async () => {
        await page.goto(path);
      },
    );
    await headerBack(page, target).click();
    await expect(page).toHaveURL(url);
  }
});

test("detail page: pantry (matching) load error with the recipe shown", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await register(page, uniqueEmail());
  const detail = await createRecipe(page);
  await page.route(/\/api\/pantry(\?.*)?$/, (route) =>
    route.request().method() === "GET"
      ? route.fulfill(fail(500))
      : route.fallback(),
  );
  await expectClear(
    page,
    "detail pantry 500",
    "Rezepte",
    async () => {
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Fehlerreis", level: 1 }),
      ).toBeVisible();
    },
    async () => {
      await page.goto(detail);
    },
  );
});

test("avatar page: save error message", async ({ page }) => {
  test.setTimeout(120_000);
  await register(page, uniqueEmail());
  await page.route("**/api/account/avatar", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill(fail(500))
      : route.fallback(),
  );
  await expectClear(
    page,
    "avatar save error",
    "Konto",
    async () => {
      await applyButton(page).click();
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    },
    async () => {
      await openAvatarPage(page);
      await pickWithMouse(page, "Apfi");
    },
  );
});
