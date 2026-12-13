import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  offlineBadge,
  register,
  uniqueEmail,
} from "./helpers";

// #172 part 3 / #185: recipe form in three style-B section cards.
// Every measurable line of the UX requirement for /recipes/new and /recipes/:id/edit.
// Decision 11.12.: after adding an ingredient the focus stays in the search.

type Lang = "de" | "en";

const T = {
  sections: {
    de: ["Grunddaten", "Zutaten", "Zubereitung"],
    en: ["Basics", "Ingredients", "Preparation"],
  },
  h1: {
    new: { de: "Rezept anlegen", en: "Add recipe" },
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

function section(page: Page, n: 0 | 1 | 2, lang: Lang = "de"): Locator {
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
  return page.locator("main section").evaluateAll((els) =>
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
  for (const lang of ["de", "en"] as const) {
    test(`three numbered section cards with H2 under the H1 (${lang})`, async ({
      page,
    }) => {
      await openNew(page);
      await switchTo(page, lang);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        T.h1.new[lang],
      );
      await expect(page.locator("main section")).toHaveCount(3);
      const h1 = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      for (const n of [0, 1, 2] as const) {
        const sec = section(page, n, lang);
        await expect(sec).toHaveCount(1);
        const h2 = sec.getByRole("heading", { level: 2 });
        await expect(h2).toHaveAccessibleName(T.sections[lang][n]);
        // aria-labelledby points to its own H2.
        const labelled = await sec.evaluate((el) => {
          const id = el.getAttribute("aria-labelledby");
          const h = id ? document.getElementById(id) : null;
          return h?.tagName === "H2" && el.contains(h);
        });
        expect(labelled, "aria-labelledby on own H2").toBe(true);
        const num = sec
          .locator('[aria-hidden="true"]')
          .filter({ hasText: String(n + 1) })
          .first();
        await expect(num).toBeVisible();
        const c = await num.evaluate((el) => {
          const s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            w: r.width,
            h: r.height,
            radius: parseFloat(s.borderTopLeftRadius),
            bg: s.backgroundColor,
            color: s.color,
          };
        });
        expect(c.w).toBeGreaterThanOrEqual(28);
        expect(c.w).toBeLessThanOrEqual(32);
        expect(c.h).toBeCloseTo(c.w, 0);
        expect(c.radius).toBeGreaterThanOrEqual(c.w / 2 - 1);
        const [r, g, b] = c.bg.match(/\d+/g)!.map(Number);
        expect(b > g && r > g, `violet: ${c.bg}`).toBe(true);
        expect(c.color).toBe("rgb(255, 255, 255)");
        const box = (await sec.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(h1.y + h1.height);
      }
      const card = await cardBoxes(page);
      expect(card[0].bg).not.toBe("rgba(0, 0, 0, 0)");
      expect(card[0].radius).toBeGreaterThan(0);
      expect(card[0].shadow).not.toBe("none");
      // Contents in the right card.
      await expect(section(page, 0, lang).locator("#recipe-name")).toHaveCount(
        1,
      );
      await expect(section(page, 1, lang).getByRole("combobox")).toHaveCount(1);
      await expect(
        section(page, 2, lang).locator("#recipe-instructions"),
      ).toHaveCount(1);
    });
  }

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
    await page.getByRole("link", { name: "Zutaten bearbeiten" }).click();
    await expect(page).toHaveURL(/\/recipes\/\d+\/edit$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      T.h1.edit.de,
    );
    for (const n of [0, 1, 2] as const)
      await expect(section(page, n)).toHaveCount(1);
    await switchTo(page, "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      T.h1.edit.en,
    );
    for (const n of [0, 1, 2] as const)
      await expect(section(page, n, "en")).toHaveCount(1);
  });
});

test.describe("measures", () => {
  for (const width of [320, 360, 390]) {
    test(`cards are viewport − 32 px wide at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openNew(page);
      const cards = await cardBoxes(page);
      expect(cards).toHaveLength(3);
      const pad = width === 320 ? [16, 16] : [20, 24];
      const gap = width === 320 ? [16, 16] : [20, 24];
      for (let i = 0; i < 3; i++) {
        expect(cards[i].width).toBeCloseTo(width - 32, 0);
        expect(cards[i].x).toBeCloseTo(16, 0);
        expect(cards[i].padding).toBeGreaterThanOrEqual(pad[0]);
        expect(cards[i].padding).toBeLessThanOrEqual(pad[1]);
        if (i > 0) {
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
        expect(c.padding).toBeGreaterThanOrEqual(20);
        expect(c.padding).toBeLessThanOrEqual(24);
      }
      const g = cards[1].y - (cards[0].y + cards[0].height);
      expect(g).toBeGreaterThanOrEqual(20);
      expect(g).toBeLessThanOrEqual(24);
    });
  }

  test("fields ≥ 44 px with 16 px text, preparation ≥ 6 lines and vertically resizable", async ({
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
      return { h: el.getBoundingClientRect().height, line, resize: s.resize };
    });
    expect(ta.h).toBeGreaterThanOrEqual(6 * ta.line);
    expect(["vertical", "both", "block"]).toContain(ta.resize);
  });

  for (const width of [320, 480, 1280]) {
    test(`save ≥ 48 px high, ${width === 320 ? "full width" : "auto width on the left"} at ${width} px`, async ({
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
        expect(b.width).toBeLessThan(card.width / 2);
        expect(b.x).toBeCloseTo(card.x, 0);
      }
    });
  }

  for (const width of [320, 1280]) {
    test(`ingredient row at ${width} px: quantity 96–120, remove 44×44, long name wraps in line 1`, async ({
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
          name: `Menge für ${name} (optional)`,
          exact: true,
        });
        const del = page.getByRole("button", {
          name: `${name} entfernen`,
          exact: true,
        });
        const label = section(page, 1).getByText(name, { exact: true });
        const q = (await qty.boundingBox())!;
        const d = (await del.boundingBox())!;
        const l = (await label.boundingBox())!;
        expect(q.width, `${name} quantity width`).toBeGreaterThanOrEqual(96);
        expect(q.width, `${name} quantity width`).toBeLessThanOrEqual(120);
        expect(d.width).toBeGreaterThanOrEqual(44);
        expect(d.height).toBeGreaterThanOrEqual(44);
        expect(l.x + l.width, "name left of quantity").toBeLessThanOrEqual(q.x);
        expect(q.x + q.width).toBeLessThanOrEqual(d.x);
        // Quantity and remove sit in the first line of the name.
        expect(q.y).toBeLessThan(l.y + 30);
        expect(Math.abs(q.y - d.y)).toBeLessThanOrEqual(4);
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
    const c1 = (await section(page, 0).boundingBox())!;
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
      .getByRole("textbox", { name: `Menge für ${LONG} (optional)` })
      .boundingBox())!;
    const d = (await page
      .getByRole("button", { name: `${LONG} entfernen` })
      .boundingBox())!;
    expect(q.width).toBeGreaterThanOrEqual(96);
    expect(q.width).toBeLessThanOrEqual(120);
    expect(Math.abs(q.y - d.y)).toBeLessThanOrEqual(4);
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
              el.closest("section") ===
              document.querySelectorAll("main section")[i],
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
    await page
      .getByRole("textbox", { name: "Menge für Tomate (optional)" })
      .fill("2");
    await instructions(page).fill("Alles in die Pfanne.");
    await switchTo(page, "en");
    for (const n of [0, 1, 2] as const)
      await expect(section(page, n, "en")).toBeVisible();
    await expect(nameField(page)).toHaveValue("Omelett");
    await expect(instructions(page)).toHaveValue("Alles in die Pfanne.");
    await expect(
      page.getByRole("textbox", { name: "Quantity of Tomato (optional)" }),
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
  test("tab order: name → search → quantity → remove → preparation → save → cancel", async ({
    page,
  }) => {
    await openNew(page);
    await addIngredient(page, "Tomate");
    await nameField(page).focus();
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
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
      .getByRole("textbox", { name: "Menge für Tomate (optional)" })
      .getAttribute("id");
    const searchId = await search(page).getAttribute("id");
    expect(seen.slice(0, 3)).toEqual([
      searchId,
      quantityId,
      "Tomate entfernen",
    ]);
    expect(seen[3]).toBe("recipe-instructions");
    expect(seen.slice(4)).toEqual(["Speichern", "Abbrechen"]);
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
