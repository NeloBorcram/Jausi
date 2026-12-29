import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  offlineBadge,
  register,
  uniqueEmail,
} from "./helpers";

// Recipe form (#172, #185): /recipes/new with the head card (name, servings, time) and the
// cards Ingredients and Preparation. Labels, the optional numbers and the head card on narrow
// screens are in recipe-create-redesign.spec.ts, field errors and leaving in ux-forms.spec.ts,
// the keyboard in the suggestion list in suggestion-keyboard.spec.ts.
// Decision 11.12.: after adding an ingredient the focus stays in the search.

type Lang = "de" | "en";

const T = {
  // Create page: card 0 is the head card (no region), then these two regions.
  createRegions: {
    de: [null, "Zutaten", "Zubereitung"],
    en: [null, "Ingredients", "Preparation"],
  },
  offline: {
    de: "Offline: Speichern ist gerade nicht möglich.",
    en: "Offline: Saving isn't possible right now.",
  },
  save: { de: "Speichern", en: "Save" },
  search: { de: "Zutat", en: "Ingredient" },
} as const;

const LONG = "Donaudampfschifffahrtsgesellschaftsknödel";
const LONG_ID = 990001;
const TEN = [
  "Ei",
  "Butter",
  "Tomate",
  "Reis",
  "Milch",
  "Zwiebel",
  "Mehl",
  "Salz",
  "Zucker",
];

/** Cards of the CREATE page: 0 = violet head card, 1 = ingredients, 2 = preparation. */
function section(page: Page, n: 0 | 1 | 2, lang: Lang = "de"): Locator {
  const name = T.createRegions[lang][n];
  return name === null
    ? page.locator("[data-testid='recipe-head']")
    : page.getByRole("region", { name, exact: true });
}

function nameField(page: Page): Locator {
  return page.locator("#recipe-name");
}

function instructions(page: Page): Locator {
  return page.locator("#recipe-instructions");
}

function search(page: Page, lang: Lang = "de"): Locator {
  return page.getByRole("combobox", { name: T.search[lang] });
}

function saveButton(page: Page, lang: Lang = "de"): Locator {
  return page.getByRole("button", { name: T.save[lang], exact: true });
}

function cancel(page: Page): Locator {
  return page.getByRole("main").getByText("Abbrechen", { exact: true });
}

function kaesi(page: Page): Locator {
  return page.locator('main img[src*="kaesi"]');
}

async function openNew(page: Page) {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await expect(nameField(page)).toBeVisible();
}

async function switchTo(page: Page, lang: Lang) {
  if (lang === "de") return;
  await chooseLanguage(page, "English");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
}

/** Serves one fake catalog ingredient with a very long name. */
async function routeLongName(page: Page) {
  await page.route(/\/api\/ingredients\?.*search=Donau/i, (route) =>
    route.fulfill({ json: [{ id: LONG_ID, name: LONG }] }),
  );
}

async function noHorizontalScroll(page: Page) {
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(scroll, "scrollWidth").toBeLessThanOrEqual(inner);
}

/** Counts form submits and the requests that would store a recipe. */
async function watchSaving(page: Page) {
  const writes: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (
      ["POST", "PUT"].includes(request.method()) &&
      pathname.startsWith("/api/recipes")
    )
      writes.push(`${request.method()} ${pathname}`);
  });
  // Implicit submission fires "submit" while the key press is handled.
  await page.evaluate(() => {
    document.documentElement.dataset.submits = "0";
    document.addEventListener(
      "submit",
      () => {
        const data = document.documentElement.dataset;
        data.submits = String(Number(data.submits) + 1);
      },
      true,
    );
  });
  const submits = () =>
    page.evaluate(() => Number(document.documentElement.dataset.submits));
  return { writes, submits };
}

test("the first ingredient: the empty state goes, the focus stays in the search and a status says so", async ({
  page,
}) => {
  await openNew(page);
  const text = section(page, 1).getByText("Noch keine Zutaten ausgewählt.", {
    exact: true,
  });
  await expect(text).toBeVisible();
  // The figure is decorative.
  await expect(kaesi(page)).toHaveAttribute("alt", "");
  await addIngredient(page, "Tomate");
  await expect(text).toBeHidden();
  await expect(kaesi(page)).toBeHidden();
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("");
  await expect(
    section(page, 1)
      .getByRole("status")
      .filter({ hasText: "Tomate hinzugefügt" }),
  ).toBeVisible();
});

test.describe("layout", () => {
  test("320, 360 and 1280 px with ten ingredients and a long name: no side scroll, no overlap, targets >= 44 px", async ({
    page,
  }) => {
    await openNew(page);
    await routeLongName(page);
    for (const n of TEN) await addIngredient(page, n);
    await search(page).fill("Donau");
    await page.getByRole("option", { name: LONG }).first().waitFor();
    await search(page).press("Enter");
    await expect(
      page.getByRole("button", { name: `${LONG} entfernen` }),
    ).toBeVisible();

    for (const width of [320, 360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await noHorizontalScroll(page);

      const last = (await section(page, 2).boundingBox())!;
      for (const action of [saveButton(page), cancel(page)]) {
        const b = (await action.boundingBox())!;
        expect(b.height, `${width}px action height`).toBeGreaterThanOrEqual(44);
        expect(b.y, `${width}px action below the last card`).toBeGreaterThan(
          last.y + last.height - 1,
        );
      }

      for (const name of ["Tomate", LONG]) {
        const what = `${width}px ${name}`;
        // A quick-selection button may share the name, so measure the row label.
        const label = section(page, 1)
          .getByRole("listitem")
          .getByText(name, { exact: true });
        const [q, u, d, l] = [
          (await page
            .getByRole("textbox", { name: `Menge für ${name}`, exact: true })
            .boundingBox())!,
          (await page
            .getByRole("combobox", { name: `Einheit für ${name}`, exact: true })
            .boundingBox())!,
          (await page
            .getByRole("button", { name: `${name} entfernen`, exact: true })
            .boundingBox())!,
          (await label.boundingBox())!,
        ];
        expect(d.width, what).toBeGreaterThanOrEqual(44);
        expect(d.height, what).toBeGreaterThanOrEqual(44);
        expect(q.height, what).toBeGreaterThanOrEqual(44);
        expect(u.height, what).toBeGreaterThanOrEqual(44);
        expect(
          l.x + l.width,
          `${what}: name left of remove`,
        ).toBeLessThanOrEqual(d.x);
        expect(q.y, `${what}: fields below the name`).toBeGreaterThanOrEqual(
          l.y + l.height - 1,
        );
        expect(
          q.x + q.width,
          `${what}: amount and unit do not overlap`,
        ).toBeLessThanOrEqual(u.x);
        const clipped = await label.evaluate(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 ||
            getComputedStyle(el).textOverflow === "ellipsis",
        );
        expect(clipped, `${what}: name clipped`).toBe(false);
      }
    }
  });

  test("fields are >= 44 px high with text >= 16 px (iOS zooms in below that); the preparation grows with its text", async ({
    page,
  }) => {
    await openNew(page);
    for (const f of [nameField(page), search(page), instructions(page)]) {
      const box = (await f.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(
        await f.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
      ).toBeGreaterThanOrEqual(16);
    }
    const line = await instructions(page).evaluate((el) => {
      const s = getComputedStyle(el);
      const line = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.2;
      return line;
    });
    await instructions(page).fill(Array(12).fill("Schritt").join("\n"));
    const grown = await instructions(page).evaluate((el) => ({
      h: el.getBoundingClientRect().height,
      hidden: el.scrollHeight - el.clientHeight,
    }));
    expect(grown.h).toBeGreaterThanOrEqual(12 * line);
    expect(grown.hidden).toBeLessThanOrEqual(1);
  });

  test("the suggestion list lies over the content, stays inside the viewport and scrolls; rows >= 44 px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openNew(page);
    const before = (await section(page, 2).boundingBox())!;
    await search(page).fill("e");
    const list = page.getByRole("listbox");
    await expect(list).toBeVisible();
    expect(
      (await section(page, 2).boundingBox())!.y,
      "content does not move",
    ).toBeCloseTo(before.y, 0);
    const box = (await list.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(568);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    const rows = await list
      .getByRole("option")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(rows.length).toBeGreaterThan(0);
    for (const h of rows) expect(h).toBeGreaterThanOrEqual(44);
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
      true,
    );
  });
});

test.describe("behaviour", () => {
  test("offline: the notice names the reason, save is disabled, the input is kept", async ({
    page,
    context,
  }) => {
    await openNew(page);
    await nameField(page).fill("Omelett");
    await context.setOffline(true);
    await expect(offlineBadge(page)).toBeVisible();
    const notice = page.getByText(T.offline.de, { exact: true });
    await expect(notice).toBeVisible();
    const disabled = await saveButton(page).evaluate(
      (el) =>
        (el as HTMLButtonElement).disabled ||
        el.getAttribute("aria-disabled") === "true",
    );
    expect(disabled).toBe(true);
    const describedBy =
      (await saveButton(page).getAttribute("aria-describedby")) ?? "";
    const noticeId = await notice.evaluate(
      (el) => el.closest("[id]")?.id ?? "",
    );
    expect(describedBy.split(" ")).toContain(noticeId);
    await expect(nameField(page)).toHaveValue("Omelett");
    await context.setOffline(false);
    await expect(notice).toBeHidden();
    await expect(saveButton(page)).toBeEnabled();
    await expect(nameField(page)).toHaveValue("Omelett");
  });

  test("language switch keeps input and chosen ingredients, names follow, no message stays in the old language", async ({
    page,
  }) => {
    await openNew(page);
    await addIngredient(page, "Tomate");
    await page.getByRole("textbox", { name: "Menge für Tomate" }).fill("2");
    await instructions(page).fill("Alles in die Pfanne.");
    // Two messages: the announcement of the ingredient and the error of the missing name.
    await expect(section(page, 1).getByRole("status")).toContainText(
      "hinzugefügt",
    );
    await saveButton(page).click();
    const error = page.locator("#recipe-name-error");
    await expect(error).toContainText("Bitte ausfüllen");

    await switchTo(page, "en");
    for (const n of [0, 1, 2] as const)
      await expect(section(page, n, "en")).toBeVisible();
    await expect(error).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(
      /hinzugefügt|Bitte ausfüllen/,
    );
    await expect(instructions(page)).toHaveValue("Alles in die Pfanne.");
    await expect(
      page.getByRole("textbox", { name: "Amount for Tomato" }),
    ).toHaveValue("2");
    await expect(
      page.getByRole("button", { name: "Remove Tomato", exact: true }),
    ).toBeVisible();
    await expect(saveButton(page, "en")).toBeVisible();

    await nameField(page).fill("Omelett");
    await chooseLanguage(page, "Deutsch");
    await expect(
      page.getByRole("button", { name: "Tomate entfernen", exact: true }),
    ).toBeVisible();
    await expect(nameField(page)).toHaveValue("Omelett");
  });
});

test.describe("keyboard and screen reader", () => {
  test("tab order: name → servings → time → search → quick choices → amount → unit → remove → preparation → save → cancel", async ({
    page,
  }) => {
    await openNew(page);
    await addIngredient(page, "Tomate");
    const quick = page.getByRole("group", {
      name: "Schnellauswahl",
      exact: true,
    });
    const common = quick.getByRole("group", {
      name: "Häufige Zutaten",
      exact: true,
    });
    const choices = [
      "Butter",
      "Ei",
      "Erdäpfel",
      "Gouda",
      "Karotte",
      "Lauch",
      "Mehl",
      "Milch",
      "Nudeln",
      "Reis",
      "Tomate",
      "Zwiebel",
    ];
    await expect(common.getByRole("button")).toHaveCount(choices.length);
    await expect(
      common.getByRole("button", { name: "Tomate", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    // The quick-selection buttons are now in the ingredient section between search
    // and the detailed rows. Check every tab stop, not just the original subsequence.
    // The unit remains one tab stop (its pills use the arrow keys).
    const order = [
      page.locator("#recipe-servings"),
      page.locator("#recipe-minutes"),
      search(page),
      ...choices.map((name) =>
        common.getByRole("button", { name, exact: true }),
      ),
      quick.getByRole("button", {
        name: "Weitere Zutaten stöbern",
        exact: true,
      }),
      page.getByRole("textbox", { name: "Menge für Tomate", exact: true }),
      page.getByRole("combobox", { name: "Einheit für Tomate", exact: true }),
      page.getByRole("button", { name: "Tomate entfernen", exact: true }),
      instructions(page),
      saveButton(page),
      cancel(page),
    ];
    await nameField(page).focus();
    for (const target of order) {
      await page.keyboard.press("Tab");
      await expect(target).toBeFocused();
    }
    // "Abbrechen" is a link that looks like a button: its focus is visible as well.
    const outline = await cancel(page).evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        style: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
      };
    });
    expect(outline.style).not.toBe("none");
    expect(outline.width).toBeGreaterThanOrEqual(2);
  });

  // Issue #98: Enter is the "done" key of a phone keyboard.
  test("Enter in a quantity field does not save, Enter on the save button does", async ({
    page,
  }) => {
    await openNew(page);
    await nameField(page).fill("Omelett");
    const names = ["Ei", "Butter", "Tomate"];
    for (const name of names) await addIngredient(page, name);
    await instructions(page).fill("Alles in die Pfanne.");
    const saving = await watchSaving(page);

    // First and last row: the form is complete, so a submit would store it.
    for (const name of [names[0]!, names.at(-1)!]) {
      const quantity = page.getByRole("textbox", {
        name: `Menge für ${name}`,
        exact: true,
      });
      await quantity.fill("2");
      await quantity.press("Enter");
      expect(await saving.submits(), `submits after Enter at ${name}`).toBe(0);
      await expect(quantity).toHaveValue("2");
    }
    await expect(page).toHaveURL(/\/recipes\/new$/);
    expect(saving.writes).toEqual([]);

    await saveButton(page).press("Enter");
    await expect(
      page.getByRole("heading", { name: "Omelett", level: 1 }),
    ).toBeVisible();
  });

  for (const lang of ["de", "en"] as const) {
    test(`axe finds nothing in the empty, the invalid and the offline form (${lang})`, async ({
      page,
      context,
    }) => {
      const scan = async (state: string) => {
        const tags = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        const mismatch = await new AxeBuilder({ page })
          .withRules(["label-content-name-mismatch"])
          .analyze();
        expect(
          [...tags.violations, ...mismatch.violations].map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`,
          ),
          state,
        ).toEqual([]);
      };
      await openNew(page);
      await switchTo(page, lang);
      await expect(section(page, 0, lang)).toBeVisible();
      await scan("empty");
      await saveButton(page, lang).click();
      await expect(page.locator("#recipe-name-error")).toBeVisible();
      await scan("errors");
      await context.setOffline(true);
      await expect(
        page.getByText(T.offline[lang], { exact: true }),
      ).toBeVisible();
      await scan("offline");
    });
  }
});
