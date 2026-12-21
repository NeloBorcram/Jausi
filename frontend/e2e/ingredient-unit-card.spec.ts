import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type Locator,
  type Page,
  type Request,
} from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";

// UX decision "Menge und Einheit" (mockups 175-zutaten-einheit-{360,320,1280}): one small card
// per ingredient (name + remove 44 px; below it the labelled fields Menge 2/5 and Einheit 3/5);
// Einheit is a free field with suggestion pills. UI only: the API keeps ONE free text
// "quantity", joined on save as "amount unit" and split on load (number/fraction first).
// The same card is used in the create form and in "Zutaten bearbeiten" on the recipe page.

const PILLS_DE = [
  "g",
  "kg",
  "ml",
  "l",
  "Stk.",
  "EL",
  "TL",
  "Prise",
  "Packung",
  "Bund",
];
const PILLS_EN = [
  "g",
  "kg",
  "ml",
  "l",
  "pcs",
  "tbsp",
  "tsp",
  "pinch",
  "pack",
  "bunch",
];

type Surface = "create" | "page-edit";

/** Create: the form itself. Page edit: recipe created first, then "Zutaten bearbeiten". */
async function openSurface(
  page: Page,
  surface: Surface,
  items: [string, string][],
): Promise<Locator> {
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Testgericht");
  for (const [name, quantity] of items) {
    await addIngredient(page, name);
    if (surface === "page-edit" && quantity)
      // Existing data: the whole text goes into the amount field, joined on save.
      await page.getByLabel(`Menge für ${name}`).fill(quantity);
  }
  if (surface === "create")
    return page.getByRole("region", { name: "Zutaten" });
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Testgericht", level: 1 }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Zutaten bearbeiten" }).click();
  return page.locator("[data-testid='ingredients-card']");
}

/** Waits until the page layout stops moving (the pills fade in and out over 180 ms). */
async function settled(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = -1;
        let same = 0;
        const tick = () => {
          const h = document.documentElement.scrollHeight;
          const m = document.querySelector("main")?.getBoundingClientRect();
          const key = h + (m ? m.height : 0);
          same = key === last ? same + 1 : 0;
          last = key;
          if (same >= 5) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}
async function focusUnit(page: Page, card: Locator, n: string) {
  await unit(card, n).focus();
  await settled(page);
}

const amount = (card: Locator, n: string) => card.getByLabel(`Menge für ${n}`);
const unit = (card: Locator, n: string) => card.getByLabel(`Einheit für ${n}`);
const pill = (card: Locator, text: string) =>
  card.getByRole("button", { name: text, exact: true });
const itemOf = (card: Locator, n: string) =>
  card.getByRole("listitem").filter({
    has: card
      .page()
      .getByRole("button", { name: `${n} entfernen`, exact: true }),
  });

function trackWrites(page: Page): Request[] {
  const w: Request[] = [];
  page.on("request", (r) => {
    if (
      ["POST", "PUT"].includes(r.method()) &&
      /\/api\/recipes(\/\d+)?$/.test(r.url())
    )
      w.push(r);
  });
  return w;
}
// The backend returns ingredients alphabetically, not in insertion order: compare as a set.
const sorted = (list: (string | null)[]) =>
  [...list].sort((a, b) => String(a).localeCompare(String(b)));
const quantities = (r: Request) =>
  r
    .postDataJSON()
    .ingredients.map((i: { quantity?: string | null }) => i.quantity ?? null);

for (const surface of ["create", "page-edit"] as const) {
  test.describe(surface, () => {
    test("visible labels Menge and Einheit, accessible names with ingredient, hint below", async ({
      page,
    }) => {
      const card = await openSurface(page, surface, [["Reis", ""]]);
      const item = itemOf(card, "Reis");
      await expect(item.getByText("Menge", { exact: true })).toBeVisible();
      await expect(item.getByText("Einheit", { exact: true })).toBeVisible();
      await expect(amount(card, "Reis")).toHaveAccessibleName(
        /^Menge für Reis/,
      );
      await expect(unit(card, "Reis")).toHaveAccessibleName(
        /^Einheit für Reis/,
      );
      await expect(unit(card, "Reis")).toHaveRole("combobox");
      await expect(
        card.getByText(
          "Menge und Einheit sind optional. Einheit wählen oder selbst tippen.",
        ),
      ).toBeVisible();
      // Free amount text: not a number field.
      expect(await amount(card, "Reis").getAttribute("type")).not.toBe(
        "number",
      );
      await expect(amount(card, "Reis")).toHaveAttribute(
        "inputmode",
        "decimal",
      );
      await expect(
        card.getByRole("button", { name: "Reis entfernen", exact: true }),
      ).toBeVisible();
    });

    test("English: Amount, Unit, units, hint", async ({ page }) => {
      const card0 = await openSurface(page, surface, [["Reis", ""]]);
      void card0;
      await chooseLanguage(page, "English");
      const card =
        surface === "create"
          ? page.getByRole("region", { name: "Ingredients" })
          : page.locator("[data-testid='ingredients-card']");
      await expect(
        card.getByText("Amount", { exact: true }).first(),
      ).toBeVisible();
      await expect(
        card.getByText("Unit", { exact: true }).first(),
      ).toBeVisible();
      await expect(
        card.getByText(
          "Amount and unit are optional. Pick a unit or type your own.",
        ),
      ).toBeVisible();
      await card.getByLabel(/^Unit for/).focus();
      await settled(page);
      for (const p of PILLS_EN) await expect(pill(card, p)).toBeVisible();
    });

    test("focusing Einheit shows the ten suggestion pills; a pill sets the unit", async ({
      page,
    }) => {
      const card = await openSurface(page, surface, [["Butter", ""]]);
      await focusUnit(page, card, "Butter");
      for (const p of PILLS_DE) await expect(pill(card, p)).toBeVisible();
      await amount(card, "Butter").fill("30");
      await focusUnit(page, card, "Butter");
      await pill(card, "g").click();
      await expect(unit(card, "Butter")).toHaveValue("g");
      await expect(pill(card, "g")).toHaveAttribute("aria-pressed", "true");
      await pill(card, "kg").click();
      await expect(unit(card, "Butter")).toHaveValue("kg");
      await expect(pill(card, "g")).toHaveAttribute("aria-pressed", "false");
      for (const p of PILLS_DE) {
        const b = (await pill(card, p).boundingBox())!;
        expect(b.height, `pill ${p}`).toBeGreaterThanOrEqual(36);
      }
    });

    test("free typing in Einheit stays possible", async ({ page }) => {
      const card = await openSurface(page, surface, [["Salz", ""]]);
      await unit(card, "Salz").fill("Messerspitze");
      await expect(unit(card, "Salz")).toHaveValue("Messerspitze");
      for (const p of PILLS_DE)
        await expect(pill(card, p)).toHaveAttribute("aria-pressed", "false");
    });

    test("keyboard: Menge -> Einheit (one tab stop, arrow keys pick a pill, Enter takes it) -> remove", async ({
      page,
    }) => {
      const card = await openSurface(page, surface, [["Mehl", ""]]);
      await amount(card, "Mehl").focus();
      await page.keyboard.press("Tab");
      await expect(unit(card, "Mehl")).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect(unit(card, "Mehl")).toHaveValue("g");
      await page.keyboard.press("Tab");
      await expect(
        card.getByRole("button", { name: "Mehl entfernen", exact: true }),
      ).toBeFocused();
    });

    test("save joins 'amount unit' into quantity", async ({ page }) => {
      const card = await openSurface(page, surface, [
        ["Reis", ""],
        ["Ei", ""],
        ["Salz", ""],
      ]);
      await amount(card, "Reis").fill("250");
      await unit(card, "Reis").fill("ml");
      await amount(card, "Ei").fill("2");
      await focusUnit(page, card, "Ei");
      await pill(card, "Stk.").click();
      await amount(card, "Salz").fill("etwas");
      const writes = trackWrites(page);
      if (surface === "create") {
        await page.getByLabel("Name", { exact: true }).fill("Testgericht");
        await page
          .getByRole("textbox", { name: "Zubereitung", exact: true })
          .fill("Kochen.");
        await page
          .getByRole("button", { name: "Speichern", exact: true })
          .click();
      } else {
        await card.getByRole("button", { name: "Speichern" }).click();
      }
      await expect.poll(() => writes.length).toBe(1);
      expect(sorted(quantities(writes[0]))).toEqual(
        sorted(["250 ml", "2 Stk.", "etwas"]),
      );
    });

    test("amount and unit both empty: quantity empty/null", async ({
      page,
    }) => {
      const card = await openSurface(page, surface, [["Reis", ""]]);
      const writes = trackWrites(page);
      if (surface === "create") {
        await page
          .getByRole("textbox", { name: "Zubereitung", exact: true })
          .fill("Kochen.");
        await page
          .getByRole("button", { name: "Speichern", exact: true })
          .click();
      } else {
        await card.getByRole("button", { name: "Speichern" }).click();
      }
      await expect.poll(() => writes.length).toBe(1);
      expect(quantities(writes[0])).toEqual([null]);
    });

    for (const width of [320, 360, 1280]) {
      test(`layout at ${width} px: remove 44x44, fields 48 px, amount 2/5 and unit 3/5 side by side, no overlap, no side scroll`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        const card = await openSurface(page, surface, [
          ["Apfel", ""],
          ["Butter", ""],
        ]);
        await focusUnit(page, card, "Apfel"); // pills open: still no overflow
        for (const n of ["Apfel", "Butter"]) {
          const [a, u, d, it] = [
            (await amount(card, n).boundingBox())!,
            (await unit(card, n).boundingBox())!,
            (await card
              .getByRole("button", { name: `${n} entfernen`, exact: true })
              .boundingBox())!,
            (await itemOf(card, n).boundingBox())!,
          ];
          expect(d.width).toBeGreaterThanOrEqual(44);
          expect(d.height).toBeGreaterThanOrEqual(44);
          expect(a.height).toBeGreaterThanOrEqual(48);
          expect(u.height).toBeGreaterThanOrEqual(48);
          expect(Math.abs(a.y - u.y)).toBeLessThanOrEqual(2);
          expect(a.x + a.width, "no overlap").toBeLessThanOrEqual(u.x);
          expect(a.width / (a.width + u.width)).toBeCloseTo(0.4, 1);
          expect(u.x + u.width).toBeLessThanOrEqual(it.x + it.width);
          expect(d.x + d.width).toBeLessThanOrEqual(it.x + it.width + 0.5);
        }
        const w = await page.evaluate(() => ({
          s: document.documentElement.scrollWidth,
          i: window.innerWidth,
        }));
        expect(w.s).toBeLessThanOrEqual(w.i);
      });
    }

    test("200 % text at 320 px: no side scroll, long name wraps, fields stay apart", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      const card = await openSurface(page, surface, [
        ["Getrocknete Tomaten", ""],
      ]);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      await focusUnit(page, card, "Getrocknete Tomaten");
      const [a, u] = [
        (await amount(card, "Getrocknete Tomaten").boundingBox())!,
        (await unit(card, "Getrocknete Tomaten").boundingBox())!,
      ];
      const overlap =
        a.x < u.x + u.width &&
        u.x < a.x + a.width &&
        a.y < u.y + u.height &&
        u.y < a.y + a.height;
      expect(overlap).toBe(false);
      const w = await page.evaluate(() => ({
        s: document.documentElement.scrollWidth,
        i: window.innerWidth,
      }));
      expect(w.s).toBeLessThanOrEqual(w.i);
    });

    test("axe 0 violations incl. label-content-name-mismatch", async ({
      page,
    }) => {
      const card = await openSurface(page, surface, [["Reis", ""]]);
      await focusUnit(page, card, "Reis");
      const tags = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      const mismatch = await new AxeBuilder({ page })
        .withRules(["label-content-name-mismatch"])
        .analyze();
      expect(
        [...tags.violations, ...mismatch.violations].map((v) => v.id),
      ).toEqual([]);
    });
  });
}

// Round trip on the recipe page: stored text is split on load, saving unchanged keeps it.
test("page edit: existing quantities are split and survive an unchanged save", async ({
  page,
}) => {
  const items: [string, string][] = [
    ["Reis", "2 Packungen"],
    ["Milch", "250 ml"],
    ["Petersilie", "1 Bund"],
    ["Salz", "etwas Salz"],
    ["Ei", ""],
  ];
  const card = await openSurface(page, "page-edit", items);
  const expected: [string, string, string][] = [
    ["Reis", "2", "Packungen"],
    ["Milch", "250", "ml"],
    ["Petersilie", "1", "Bund"],
    ["Salz", "", "etwas Salz"], // not splittable: stays complete (in Einheit today, never lost)
    ["Ei", "", ""],
  ];
  for (const [n, a, u] of expected) {
    if (n === "Salz") {
      const joined =
        `${await amount(card, n).inputValue()} ${await unit(card, n).inputValue()}`.trim();
      expect(joined, "no data loss for 'etwas Salz'").toBe("etwas Salz");
    } else {
      await expect(amount(card, n)).toHaveValue(a);
      await expect(unit(card, n)).toHaveValue(u);
    }
  }
  const writes = trackWrites(page);
  await card.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("button", { name: "Zutaten bearbeiten" }),
  ).toBeVisible();
  // Saving unchanged must not alter any quantity (no PUT is fine as well).
  for (const w of writes)
    expect(sorted(quantities(w))).toEqual(
      sorted(["2 Packungen", "250 ml", "1 Bund", "etwas Salz", null]),
    );
  await page.reload();
  const stored = await page.evaluate(async () => {
    const id = location.pathname.split("/").pop();
    return (await (await fetch(`/api/recipes/${id}`)).json()).ingredients.map(
      (i: { quantity?: string | null }) => i.quantity ?? null,
    );
  });
  expect(sorted(stored)).toEqual(
    sorted(["2 Packungen", "250 ml", "1 Bund", "etwas Salz", null]),
  );
});

test("page edit: the matching pill is marked for a loaded unit", async ({
  page,
}) => {
  const card = await openSurface(page, "page-edit", [["Milch", "250 ml"]]);
  await focusUnit(page, card, "Milch");
  await expect(pill(card, "ml")).toHaveAttribute("aria-pressed", "true");
});
