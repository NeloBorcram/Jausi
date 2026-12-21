import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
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

test("recipe that does not exist (404) on the detail page", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await register(page, uniqueEmail());
  await expectClear(
    page,
    "detail 404",
    "Rezepte",
    async () => {
      await expect(
        page.getByRole("main").getByText("Dieses Rezept gibt es nicht (mehr)."),
      ).toBeVisible();
    },
    async () => {
      await page.goto(MISSING);
    },
  );
});

test("detail page load error (500) shows the red message clear of the button", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await register(page, uniqueEmail());
  await page.route(/\/api\/recipes\/\d+$/, (route) =>
    route.request().method() === "GET"
      ? route.fulfill(fail(500))
      : route.fallback(),
  );
  await expectClear(
    page,
    "detail 500",
    "Rezepte",
    async () => {
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    },
    async () => {
      await page.goto(MISSING);
    },
  );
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

test('edit page: recipe does not exist (404) shows "Das gibt es nicht (mehr)."', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await register(page, uniqueEmail());
  await expectClear(
    page,
    "edit 404",
    "Rezept",
    async () => {
      await expect(
        page.getByRole("main").getByRole("alert").filter({
          hasText: "Das gibt es nicht (mehr).",
        }),
      ).toBeVisible();
    },
    async () => {
      await page.goto(`${MISSING}/edit`);
    },
  );
});

test("edit page: load error (500)", async ({ page }) => {
  test.setTimeout(120_000);
  await register(page, uniqueEmail());
  await page.route(/\/api\/recipes\/\d+$/, (route) =>
    route.request().method() === "GET"
      ? route.fulfill(fail(500))
      : route.fallback(),
  );
  await expectClear(
    page,
    "edit 500",
    "Rezept",
    async () => {
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    },
    async () => {
      await page.goto(`${MISSING}/edit`);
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

// Not found card (advice 21.12.): the existing notice card (#267 / StateCard) in a warm
// orange variant, not red text. Tile #fff0e4, text #8a3f0c, icon "search", optional 44 px
// secondary button back to the archive / back. Only NOT_FOUND; other messages stay.
const NOT_FOUND_STATES = [
  {
    name: "detail 404",
    path: MISSING,
    text: "Dieses Rezept gibt es nicht (mehr).",
    button: /^Zurück zum Archiv$/,
    buttonEn: /^Back to recipes$/,
  },
  {
    name: "edit 404",
    path: `${MISSING}/edit`,
    text: "Das gibt es nicht (mehr).",
    button: /^Zurück$/,
    buttonEn: /^Back$/,
  },
] as const;

for (const s of NOT_FOUND_STATES) {
  test(`${s.name}: orange notice card with search icon and 44 px button`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await register(page, uniqueEmail());
    for (const lang of ["de", "en"] as const) {
      if (lang === "en") await chooseLanguage(page, "English");
      for (const v of VIEWPORTS) {
        const where = `${s.name} ${lang} @ ${v.name}`;
        await page.setViewportSize({ width: v.width, height: 800 });
        await page.goto(s.path);
        if (v.big)
          await page.evaluate(() => {
            document.documentElement.style.fontSize = "200%";
          });
        const main = page.getByRole("main");
        const button = main
          .getByRole(/** link or button */ "link")
          .or(main.getByRole("button"))
          .filter({ hasText: lang === "de" ? s.button : s.buttonEn });
        await expect(button, `${where}: button`).toBeVisible();
        const info = await button.evaluate((btn) => {
          const mainEl = document.querySelector("main")!;
          let card: Element | null = btn;
          while (card && card !== mainEl && !card.querySelector(".ui-tile"))
            card = card.parentElement;
          if (!card || card === mainEl) return { found: false as const };
          const tile = card.querySelector(".ui-tile")!;
          const title = [...card.querySelectorAll("*")].find(
            (e) =>
              !e.contains(btn) &&
              [...e.childNodes].some(
                (n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "",
              ),
          )!;
          const cs = getComputedStyle(card);
          const all = [card, ...card.querySelectorAll("*")].map((e) => {
            const c = getComputedStyle(e);
            return `${c.color}|${c.backgroundColor}|${c.borderTopColor}`;
          });
          const cr = card.getBoundingClientRect();
          const br = btn.getBoundingClientRect();
          const svg = tile.querySelector("svg");
          return {
            found: true as const,
            tileBg: getComputedStyle(tile).backgroundColor,
            titleColor: getComputedStyle(title).color,
            titleWrap: getComputedStyle(title).overflowWrap,
            titleSize: parseFloat(getComputedStyle(title).fontSize),
            cardBg: cs.backgroundColor,
            cardTop: cr.top,
            cardLeft: cr.left,
            cardRight: cr.right,
            btnH: br.height,
            btnW: br.width,
            btnLeft: br.left,
            btnRight: br.right,
            icon: svg?.innerHTML ?? "",
            iconHidden: svg?.getAttribute("aria-hidden") === "true",
            red: all.some((c) => c.includes("rgb(180, 35, 24)")),
          };
        });
        expect(info.found, `${where}: card with tile around the button`).toBe(
          true,
        );
        if (!info.found) continue;
        expect(info.tileBg, `${where}: tile`).toBe("rgb(255, 240, 228)");
        expect(info.titleColor, `${where}: title`).toBe("rgb(138, 63, 12)");
        expect(info.red, `${where}: no red`).toBe(false);
        expect(info.cardBg, `${where}: white card`).toBe("rgb(255, 255, 255)");
        expect(info.icon, `${where}: search icon`).toContain("M21 21l-4.5-4.5");
        expect(info.iconHidden, `${where}: icon hidden from AT`).toBe(true);
        expect(info.titleWrap, `${where}: wraps`).toBe("anywhere");
        if (!v.big)
          expect(
            info.titleSize,
            `${where}: title does not shrink`,
          ).toBeGreaterThanOrEqual(16);
        expect(info.btnH, `${where}: button height`).toBeGreaterThanOrEqual(44);
        expect(info.btnW, `${where}: button width`).toBeGreaterThanOrEqual(44);
        if (v.width < 480)
          expect(
            info.btnRight - info.btnLeft,
            `${where}: full width button`,
          ).toBeGreaterThanOrEqual((info.cardRight - info.cardLeft) * 0.7);
        if (v.width < 960)
          expect(
            info.cardTop,
            `${where}: 56 px free at the top`,
          ).toBeGreaterThanOrEqual(72 + 44);
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(over, `${where}: no side scroll`).toBe(false);
      }
    }
  });

  test(`${s.name}: text kept, role alert on the edit page, button leads back`, async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await page.goto(s.path);
    const main = page.getByRole("main");
    await expect(main.getByText(s.text)).toBeVisible();
    if (s.path.endsWith("/edit"))
      await expect(
        main.getByRole("alert").filter({ hasText: s.text }),
      ).toBeVisible();
    await main
      .getByRole("link")
      .or(main.getByRole("button"))
      .filter({ hasText: s.button })
      .click();
    await expect(page).toHaveURL(
      s.path.endsWith("/edit") ? /\/recipes\/\d+$/ : /\/recipes$/,
    );
  });
}
