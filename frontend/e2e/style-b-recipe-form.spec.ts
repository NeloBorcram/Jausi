import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  offlineBadge,
  register,
  uniqueEmail,
  openEditPage,
} from "./helpers";

// #172 part 3 / #185: recipe form in style-B cards. Since the "Anlegen angleichen" redesign
// (UX decision: create looks like the recipe page) /recipes/new has a violet head card
// (name, servings, time) plus the cards Ingredients and Preparation, without numbers;
// /recipes/:id/edit keeps the three numbered cards. The new structure is in
// recipe-create-redesign.spec.ts.
// Every measurable line of the UX requirement for /recipes/new and /recipes/:id/edit.
// Decision 11.12.: after adding an ingredient the focus stays in the search.

type Lang = "de" | "en";

const T = {
  sections: {
    de: ["Grunddaten", "Zutaten", "Zubereitung"],
    en: ["Basics", "Ingredients", "Preparation"],
  },
  // Create page: card 0 is the head card (no region), then these two regions.
  createRegions: {
    de: [null, "Zutaten", "Zubereitung"],
    en: [null, "Ingredients", "Preparation"],
  },
  h1: {
    new: { de: "Neues Rezept", en: "New recipe" },
    edit: { de: "Rezept bearbeiten", en: "Edit recipe" },
  },
  empty: {
    de: "Noch keine Zutaten ausgewählt.",
    en: "No ingredients selected yet.",
  },
  offline: {
    de: "Offline: Speichern ist gerade nicht möglich.",
    en: "Offline: Saving isn't possible right now.",
  },
  save: { de: "Speichern", en: "Save" },
  cancel: { de: "Abbrechen", en: "Cancel" },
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

/** Cards of the EDIT page: the three numbered cards. */
function editSection(page: Page, n: 0 | 1 | 2, lang: Lang = "de"): Locator {
  return page.getByRole("region", { name: T.sections[lang][n], exact: true });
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

function cancel(page: Page, lang: Lang = "de"): Locator {
  return page.getByRole("main").getByText(T.cancel[lang], { exact: true });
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

async function cardBoxes(page: Page) {
  return page
    .locator("main section, main [data-testid='recipe-head']")
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return {
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          padding: parseFloat(s.paddingLeft),
          bg: s.backgroundColor,
          radius: parseFloat(s.borderTopLeftRadius),
          shadow: s.boxShadow,
        };
      }),
    );
}

test.describe("structure", () => {
  test("save and cancel below the last card, not inside a card", async ({
    page,
  }) => {
    await openNew(page);
    const last = (await section(page, 2).boundingBox())!;
    for (const el of [saveButton(page), cancel(page)]) {
      expect(await el.evaluate((e) => e.closest("section") === null)).toBe(
        true,
      );
      expect((await el.boundingBox())!.y).toBeGreaterThanOrEqual(
        last.y + last.height,
      );
    }
  });

  for (const lang of ["de", "en"] as const) {
    test(`empty state with decorative Käsi disappears after the first ingredient (${lang})`, async ({
      page,
    }) => {
      await openNew(page);
      await switchTo(page, lang);
      const text = section(page, 1, lang).getByText(T.empty[lang], {
        exact: true,
      });
      await expect(text).toBeVisible();
      await expect(kaesi(page)).toHaveCount(1);
      const k = kaesi(page);
      const hidden = await k.evaluate(
        (el) =>
          el.closest('[aria-hidden="true"]') !== null ||
          el.getAttribute("alt") === "",
      );
      expect(hidden).toBe(true);
      const h = (await k.boundingBox())!.height;
      expect(h).toBeGreaterThanOrEqual(64);
      expect(h).toBeLessThanOrEqual(80);
      await search(page, lang).fill(lang === "de" ? "Tomate" : "Tomato");
      await page
        .getByRole("option", {
          name: lang === "de" ? "Tomate" : "Tomato",
          exact: true,
        })
        .first()
        .waitFor();
      await search(page, lang).press("Enter");
      await expect(text).toBeHidden();
      await expect(kaesi(page)).toBeHidden();
    });
  }

  test("edit page uses the same cards with H1 Rezept bearbeiten / Edit recipe", async ({
    page,
  }) => {
    await openNew(page);
    await nameField(page).fill("Omelett");
    await addIngredient(page, "Ei");
    await instructions(page).fill("Alles in die Pfanne.");
    await saveButton(page).click();
    await expect(
      page.getByRole("heading", { name: "Omelett", level: 1 }),
    ).toBeVisible();
    await openEditPage(page);
    await expect(page).toHaveURL(/\/recipes\/\d+\/edit$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      T.h1.edit.de,
    );
    for (const n of [0, 1, 2] as const)
      await expect(editSection(page, n)).toHaveCount(1);
    await switchTo(page, "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      T.h1.edit.en,
    );
    for (const n of [0, 1, 2] as const)
      await expect(editSection(page, n, "en")).toHaveCount(1);
  });
});

test.describe("measures", () => {
  for (const width of [320, 360, 390]) {
    test(`cards are viewport − 32 px wide at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openNew(page);
      const cards = await cardBoxes(page);
      expect(cards).toHaveLength(3); // head card + two cards
      const pad = width === 320 ? [16, 16] : [20, 24];
      const gap = width === 320 ? [16, 16] : [20, 24];
      for (let i = 0; i < 3; i++) {
        expect(cards[i].width).toBeCloseTo(width - 32, 0);
        expect(cards[i].x).toBeCloseTo(16, 0);
        if (i > 0) {
          expect(cards[i].padding).toBeGreaterThanOrEqual(pad[0]);
          expect(cards[i].padding).toBeLessThanOrEqual(pad[1]);
        }
        if (i > 1) {
          const g = cards[i].y - (cards[i - 1].y + cards[i - 1].height);
          expect(g, `gap ${i}`).toBeGreaterThanOrEqual(gap[0]);
          expect(g, `gap ${i}`).toBeLessThanOrEqual(gap[1]);
        }
      }
    });
  }

  for (const width of [768, 1280]) {
    test(`column at most 640 px and centred at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await openNew(page);
      const cards = await cardBoxes(page);
      for (const c of cards) {
        expect(c.width).toBeLessThanOrEqual(640);
        if (width === 1280) expect(c.width).toBeGreaterThanOrEqual(600);
        expect(c.x + c.width / 2).toBeCloseTo(width / 2, 0);
      }
      const g = cards[2].y - (cards[1].y + cards[1].height);
      expect(g).toBeGreaterThanOrEqual(20);
      expect(g).toBeLessThanOrEqual(24);
    });
  }

  test("fields ≥ 44 px with 16 px text, preparation ≥ 6 lines and growing with its text", async ({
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
    const ta = await instructions(page).evaluate((el) => {
      const s = getComputedStyle(el);
      const line = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.2;
      return { h: el.getBoundingClientRect().height, line };
    });
    expect(ta.h).toBeGreaterThanOrEqual(6 * ta.line);
    await instructions(page).fill(Array(12).fill("Schritt").join("\n"));
    const grown = await instructions(page).evaluate((el) => ({
      h: el.getBoundingClientRect().height,
      hidden: el.scrollHeight - el.clientHeight,
    }));
    expect(grown.h).toBeGreaterThanOrEqual(12 * ta.line);
    expect(grown.hidden).toBeLessThanOrEqual(1);
  });

  for (const width of [320, 480, 1280]) {
    test(`save ≥ 48 px high, ${width === 320 ? "full width" : "auto width on the right"} at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await openNew(page);
      const b = (await saveButton(page).boundingBox())!;
      const card = (await cardBoxes(page))[2];
      expect(b.height).toBeGreaterThanOrEqual(48);
      if (width === 320) {
        expect(b.width).toBeCloseTo(card.width, 0);
      } else {
        // Redesign: side by side from 480 px, "Save" on the right (rule 4).
        expect(b.width).toBeLessThan(card.width / 2);
        expect(b.x + b.width).toBeCloseTo(card.x + card.width, 0);
      }
    });
  }

  // Redesign "Menge und Einheit": small card per ingredient; amount (2/5) and unit (3/5)
  // side by side, labelled; remove button 44 px next to the (wrapping) name.
  for (const width of [320, 1280]) {
    test(`ingredient card at ${width} px: amount and unit side by side, remove 44×44, long name wraps`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await openNew(page);
      await routeLongName(page);
      await addIngredient(page, "Tomate");
      await search(page).fill("Donau");
      await page.getByRole("option", { name: LONG }).first().waitFor();
      await search(page).press("Enter");
      for (const name of ["Tomate", LONG]) {
        const qty = page.getByRole("textbox", {
          name: `Menge für ${name}`,
          exact: true,
        });
        const unit = page.getByRole("combobox", {
          name: `Einheit für ${name}`,
          exact: true,
        });
        const del = page.getByRole("button", {
          name: `${name} entfernen`,
          exact: true,
        });
        const label = section(page, 1).getByText(name, { exact: true });
        const [q, u, d, l] = [
          (await qty.boundingBox())!,
          (await unit.boundingBox())!,
          (await del.boundingBox())!,
          (await label.boundingBox())!,
        ];
        expect(d.width).toBeGreaterThanOrEqual(44);
        expect(d.height).toBeGreaterThanOrEqual(44);
        expect(q.height).toBeGreaterThanOrEqual(48);
        expect(l.x + l.width, "name left of remove").toBeLessThanOrEqual(d.x);
        expect(q.y, "fields below the name").toBeGreaterThanOrEqual(
          l.y + l.height - 1,
        );
        expect(Math.abs(q.y - u.y)).toBeLessThanOrEqual(2);
        expect(q.x + q.width, "no overlap").toBeLessThanOrEqual(u.x);
        expect(q.width / (q.width + u.width), "2/5 : 3/5").toBeCloseTo(0.4, 1);
        const clipped = await label.evaluate(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 ||
            getComputedStyle(el).textOverflow === "ellipsis",
        );
        expect(clipped, `${name} not clipped`).toBe(false);
      }
      await noHorizontalScroll(page);
    });
  }

  test("suggestion list overlays content, inside the viewport, rows ≥ 44 px, max 6 visible", async ({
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
    expect(rows.length).toBeGreaterThan(6);
    for (const h of rows) expect(h).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeLessThanOrEqual(6 * Math.max(...rows) + 8);
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
      true,
    );
  });

  test("no horizontal scroll 320–1280 with 10 ingredients and a long name", async ({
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
    for (const width of [320, 360, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await noHorizontalScroll(page);
    }
  });

  test("1280×720: card 1 and the head of card 2 visible without scrolling", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openNew(page);
    const c1 = (await section(page, 0).boundingBox())!; // head card
    expect(c1.y + c1.height).toBeLessThanOrEqual(720);
    const h2 = (await section(page, 1)
      .getByRole("heading", { level: 2 })
      .boundingBox())!;
    expect(h2.y + h2.height).toBeLessThanOrEqual(720);
  });

  test("zoom 200 % (640×360): no horizontal scroll, ingredient row as at 320 px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 640, height: 360 });
    await openNew(page);
    await routeLongName(page);
    await search(page).fill("Donau");
    await page.getByRole("option", { name: LONG }).first().waitFor();
    await search(page).press("Enter");
    const q = (await page
      .getByRole("textbox", { name: `Menge für ${LONG}` })
      .boundingBox())!;
    const d = (await page
      .getByRole("button", { name: `${LONG} entfernen` })
      .boundingBox())!;
    expect(q.width).toBeGreaterThanOrEqual(80);
    expect(q.y).toBeGreaterThan(d.y - 4); // card layout: fields below name and button
    await noHorizontalScroll(page);
  });
});

test.describe("behaviour", () => {
  for (const lang of ["de", "en"] as const) {
    test(`offline: orange notice right above the actions, save disabled, input kept (${lang})`, async ({
      page,
      context,
    }) => {
      await openNew(page);
      await switchTo(page, lang);
      await nameField(page).fill("Omelett");
      await context.setOffline(true);
      await expect(offlineBadge(page, lang)).toBeVisible();
      const notice = page.getByText(T.offline[lang], { exact: true });
      await expect(notice).toBeVisible();
      const n = (await notice.boundingBox())!;
      const s = (await saveButton(page, lang).boundingBox())!;
      expect(n.y + n.height).toBeLessThanOrEqual(s.y);
      expect(s.y - (n.y + n.height), "directly above").toBeLessThanOrEqual(24);
      expect(
        await notice.evaluate((el) => el.closest("section") === null),
      ).toBe(true);
      const bg = await notice.evaluate((el) => {
        let e: Element | null = el;
        while (e) {
          const c = getComputedStyle(e).backgroundColor;
          if (c !== "rgba(0, 0, 0, 0)") return c;
          e = e.parentElement;
        }
        return "";
      });
      const [r, g, b] = bg.match(/\d+/g)!.map(Number);
      expect(r > g && g > b, `orange: ${bg}`).toBe(true);
      const disabled = await saveButton(page, lang).evaluate(
        (el) =>
          (el as HTMLButtonElement).disabled ||
          el.getAttribute("aria-disabled") === "true",
      );
      expect(disabled).toBe(true);
      const describedBy =
        (await saveButton(page, lang).getAttribute("aria-describedby")) ?? "";
      const noticeId = await notice.evaluate(
        (el) => el.closest("[id]")?.id ?? "",
      );
      expect(describedBy.split(" ")).toContain(noticeId);
      await expect(nameField(page)).toHaveValue("Omelett");
      await context.setOffline(false);
      await expect(notice).toBeHidden();
      await expect(saveButton(page, lang)).toBeEnabled();
      await expect(nameField(page)).toHaveValue("Omelett");
    });
  }

  for (const lang of ["de", "en"] as const) {
    test(`errors below each field in its card, red frame, focus on the first (${lang})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 500 });
      await openNew(page);
      await switchTo(page, lang);
      await instructions(page).focus();
      await saveButton(page, lang).click();
      await expect(nameField(page)).toBeFocused();
      await expect(nameField(page)).toBeInViewport();
      for (const [n, field, errId] of [
        [0, nameField(page), "recipe-name-error"],
        [1, search(page, lang), "recipe-ingredients-error"],
        [2, instructions(page), "recipe-instructions-error"],
      ] as const) {
        const err = page.locator(`#${errId}`);
        await expect(err).toBeVisible();
        expect(
          await err.evaluate(
            (el, i) =>
              el.closest("section, [data-testid='recipe-head']") ===
              document.querySelectorAll(
                "main section, main [data-testid='recipe-head']",
              )[i],
            n,
          ),
        ).toBe(true);
        const f = (await field.boundingBox())!;
        const e = (await err.boundingBox())!;
        expect(e.y, `${errId} below field`).toBeGreaterThanOrEqual(
          f.y + f.height - 1,
        );
        expect(
          e.y - (f.y + f.height),
          `${errId} directly below`,
        ).toBeLessThanOrEqual(16);
        expect(
          await field.evaluate((el) => getComputedStyle(el).borderTopColor),
        ).toMatch(/rgb\((1\d\d|2\d\d), \d{1,2}, \d{1,2}\)/);
      }
    });
  }

  test("language switch keeps input and chosen ingredients, names follow the language", async ({
    page,
  }) => {
    await openNew(page);
    await nameField(page).fill("Omelett");
    await addIngredient(page, "Tomate");
    await page.getByRole("textbox", { name: "Menge für Tomate" }).fill("2");
    await instructions(page).fill("Alles in die Pfanne.");
    await switchTo(page, "en");
    for (const n of [0, 1, 2] as const)
      await expect(section(page, n, "en")).toBeVisible();
    await expect(nameField(page)).toHaveValue("Omelett");
    await expect(instructions(page)).toHaveValue("Alles in die Pfanne.");
    await expect(
      page.getByRole("textbox", { name: "Amount for Tomato" }),
    ).toHaveValue("2");
    await expect(
      page.getByRole("button", { name: "Remove Tomato", exact: true }),
    ).toBeVisible();
    await expect(saveButton(page, "en")).toBeVisible();
  });

  test("search keyboard: ↓ first, ↑ last, Enter takes, Escape closes", async ({
    page,
  }) => {
    await openNew(page);
    const input = search(page);
    await input.fill("To");
    const options = page.getByRole("option");
    await expect(options.first()).toBeVisible();
    await input.press("ArrowDown");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    await input.press("Escape");
    await expect(page.getByRole("listbox")).toBeHidden();
    await input.fill("Tom");
    await expect(options.first()).toBeVisible();
    await input.press("ArrowUp");
    await expect(options.last()).toHaveAttribute("aria-selected", "true");
    const name = (await options.last().textContent())!.trim();
    await input.press("Enter");
    await expect(
      page.getByRole("button", { name: `${name} entfernen` }),
    ).toBeVisible();
  });

  for (const lang of ["de", "en"] as const) {
    test(`after adding, focus stays in the search and a status says "… added" (${lang})`, async ({
      page,
    }) => {
      await openNew(page);
      await switchTo(page, lang);
      const name = lang === "de" ? "Tomate" : "Tomato";
      await search(page, lang).fill(name);
      await page.getByRole("option", { name, exact: true }).first().waitFor();
      await search(page, lang).press("Enter");
      await expect(search(page, lang)).toBeFocused();
      await expect(search(page, lang)).toHaveValue("");
      await expect(
        section(page, 1, lang)
          .getByRole("status")
          .filter({
            hasText: lang === "de" ? "Tomate hinzugefügt" : "Tomato added",
          }),
      ).toHaveCount(1);
    });
  }
});

test.describe("keyboard and screen reader", () => {
  test("tab order: name → servings → time → search → amount → unit → remove → preparation → save → cancel", async ({
    page,
  }) => {
    await openNew(page);
    await addIngredient(page, "Tomate");
    await nameField(page).focus();
    const seen: string[] = [];
    for (let i = 0; i < 9; i++) {
      await page.keyboard.press("Tab");
      seen.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          return (
            el.getAttribute("aria-label") || el.id || el.textContent!.trim()
          );
        }),
      );
    }
    const quantityId = await page
      .getByRole("textbox", { name: "Menge für Tomate" })
      .getAttribute("id");
    const unitId = await page
      .getByRole("combobox", { name: "Einheit für Tomate" })
      .getAttribute("id");
    const searchId = await search(page).getAttribute("id");
    // Redesign: servings and time (optional) sit in the head card after the name.
    expect(seen.slice(0, 2)).toEqual(["recipe-servings", "recipe-minutes"]);
    // The unit is one tab stop (combobox: the pills are chosen with the arrow keys).
    expect(seen.slice(2, 6)).toEqual([
      searchId,
      quantityId,
      unitId,
      "Tomate entfernen",
    ]);
    expect(seen[6]).toBe("recipe-instructions");
    expect(seen.slice(7)).toEqual(["Speichern", "Abbrechen"]);
  });

  for (const lang of ["de", "en"] as const) {
    for (const state of ["empty", "errors", "offline"] as const) {
      test(`axe 0 violations ${lang.toUpperCase()} ${state}`, async ({
        page,
        context,
      }) => {
        await openNew(page);
        await switchTo(page, lang);
        await expect(section(page, 0, lang)).toBeVisible();
        if (state === "errors") {
          await saveButton(page, lang).click();
          await expect(page.locator("#recipe-name-error")).toBeVisible();
        }
        if (state === "offline") {
          await context.setOffline(true);
          await expect(
            page.getByText(T.offline[lang], { exact: true }),
          ).toBeVisible();
        }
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
        ).toEqual([]);
      });
    }
  }
});
