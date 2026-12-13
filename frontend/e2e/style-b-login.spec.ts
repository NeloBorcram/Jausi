import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { chooseLanguage, languageButton, offlineBadge } from "./helpers";

// #172 part 2: login and register in style B with Möhrchen in the welcome block.
// Every measurable line of the UX requirement for /login and /register.

type Lang = "de" | "en";

const PAGES = {
  "/login": {
    h1: { de: "Anmelden", en: "Sign in" },
    kicker: { de: "Willkommen zurück", en: "Welcome back" },
    sub: {
      de: "Melde dich an und plane deine Jause.",
      en: "Sign in to plan your meals.",
    },
    button: { de: "Anmelden", en: "Sign in" },
    title: { de: "Anmelden – Jausi", en: "Sign in – Jausi" },
    switchLink: {
      de: "Noch kein Konto? Jetzt anlegen",
      en: "No account yet? Create one",
    },
  },
  "/register": {
    h1: { de: "Konto anlegen", en: "Create account" },
    kicker: { de: "Willkommen bei Jausi", en: "Welcome to Jausi" },
    sub: {
      de: "Schnell angelegt – dann weißt du, was du kochen kannst.",
      en: "Quick to set up – then see what you can cook.",
    },
    button: { de: "Konto anlegen", en: "Create account" },
    title: { de: "Konto anlegen – Jausi", en: "Create account – Jausi" },
    switchLink: {
      de: "Schon ein Konto? Jetzt anmelden",
      en: "Already have an account? Sign in",
    },
  },
} as const;
type Path = keyof typeof PAGES;
const PATHS = Object.keys(PAGES) as Path[];

const MASCOT_HEIGHT: [number, number, number][] = [
  [320, 96, 112],
  [390, 112, 128],
  [1280, 140, 160],
];

function mascot(page: Page): Locator {
  return page.locator('img[src*="moehrchen"]');
}

function h1(page: Page): Locator {
  return page.getByRole("heading", { level: 1 });
}

function emailField(page: Page, lang: Lang = "de"): Locator {
  return page.getByLabel(lang === "de" ? "E-Mail-Adresse" : "Email address");
}

function passwordField(page: Page, lang: Lang = "de"): Locator {
  return page.getByLabel(lang === "de" ? "Passwort" : "Password", {
    exact: true,
  });
}

function mainButton(page: Page, path: Path, lang: Lang = "de"): Locator {
  return page.getByRole("button", {
    name: PAGES[path].button[lang],
    exact: true,
  });
}

/** The form card: the form or its nearest ancestor with its own background. */
async function cardBox(page: Page) {
  return page.locator("main form").evaluate((form) => {
    let el: Element | null = form;
    while (el && el.tagName !== "MAIN") {
      const bg = getComputedStyle(el).backgroundColor;
      if (bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return {
          x: r.x,
          width: r.width,
          bg,
          padding: parseFloat(s.paddingLeft),
          inner:
            r.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight),
          radius: parseFloat(s.borderTopLeftRadius),
          shadow: s.boxShadow,
          bodyBg: getComputedStyle(document.body).backgroundColor,
          bodyImage: getComputedStyle(document.body).backgroundImage,
          mainImage: getComputedStyle(document.querySelector("main")!)
            .backgroundImage,
        };
      }
      el = el.parentElement;
    }
    return null;
  });
}

async function noHorizontalScroll(page: Page) {
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(scroll, "scrollWidth").toBeLessThanOrEqual(inner);
}

async function fullyInViewport(page: Page, locator: Locator, what: string) {
  const box = (await locator.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box, what).not.toBeNull();
  expect(box.y, `${what} top`).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, `${what} bottom`).toBeLessThanOrEqual(vp.height);
}

async function switchTo(page: Page, lang: Lang) {
  if (lang === "de") return;
  await chooseLanguage(page, "English");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
}

/** Positions of everything in the welcome block and the form. */
async function layout(page: Page) {
  return page.evaluate(() =>
    Array.from(
      document.querySelectorAll(
        "main img, main h1, main p, main form, main input, main button",
      ),
    ).map((el) => {
      const r = el.getBoundingClientRect();
      return [el.tagName, r.x, r.y, r.width, r.height];
    }),
  );
}

for (const path of PATHS) {
  test.describe(path, () => {
    test("order: header, welcome block, form card, switch link", async ({
      page,
    }) => {
      await page.goto(path);
      const header = (await page.getByRole("banner").boundingBox())!;
      const img = (await mascot(page).boundingBox())!;
      const kicker = (await page
        .getByText(PAGES[path].kicker.de, { exact: true })
        .boundingBox())!;
      const heading = (await h1(page).boundingBox())!;
      const sub = (await page
        .getByText(PAGES[path].sub.de, { exact: true })
        .boundingBox())!;
      const form = (await page.locator("main form").boundingBox())!;
      const link = (await page
        .getByRole("link", { name: PAGES[path].switchLink.de })
        .boundingBox())!;
      expect(header.y + header.height).toBeLessThanOrEqual(img.y);
      expect(img.y + img.height).toBeLessThanOrEqual(kicker.y);
      expect(kicker.y + kicker.height).toBeLessThanOrEqual(heading.y);
      expect(heading.y + heading.height).toBeLessThanOrEqual(sub.y);
      expect(sub.y + sub.height).toBeLessThanOrEqual(form.y);
      expect(form.y + form.height).toBeLessThanOrEqual(link.y);
      // Header unchanged: logo, language menu "DE ▾" on the right.
      await expect(languageButton(page)).toContainText("DE");
    });

    test("Möhrchen is decorative, not focusable, the big icon appears once", async ({
      page,
    }) => {
      await page.goto(path);
      const img = mascot(page);
      await expect(img).toHaveCount(1);
      await expect(img).toBeVisible();
      await expect(img).toHaveAttribute("src", /moehrchen-tasche[^/]*\.webp/);
      const decorative = await img.evaluate(
        (el) =>
          el.getAttribute("alt") === "" ||
          el.closest('[aria-hidden="true"]') !== null,
      );
      expect(decorative, 'alt="" or aria-hidden').toBe(true);
      expect(
        await img.evaluate(
          (el) => (el as HTMLElement).tabIndex < 0 && !el.closest("a,button"),
        ),
      ).toBe(true);
      // The header logo stays small (32 px), no big app icon in main.
      const logo = (await page
        .getByRole("banner")
        .locator("img")
        .first()
        .boundingBox())!;
      expect(logo.height).toBeLessThanOrEqual(40);
      await expect(page.locator('main img[src*="favicon"]')).toHaveCount(0);
    });

    for (const [width, min, max] of MASCOT_HEIGHT) {
      test(`Möhrchen is ${min}–${max} px high at ${width} px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(path);
        const box = (await mascot(page).boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(min);
        expect(box.height).toBeLessThanOrEqual(max);
      });
    }

    for (const width of [320, 360, 390]) {
      test(`card is viewport − 32 px wide at ${width} px, fields and button fill it`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(path);
        const card = (await cardBox(page))!;
        expect(card, "card with own background").not.toBeNull();
        expect(card.width).toBeCloseTo(width - 32, 0);
        expect(card.x).toBeCloseTo(16, 0);
        expect(card.padding).toBeGreaterThanOrEqual(16);
        expect(card.padding).toBeLessThanOrEqual(20);
        for (const field of [emailField(page), passwordField(page)]) {
          const box = (await field.boundingBox())!;
          expect(box.width, "field width").toBeCloseTo(card.inner, 0);
        }
        const button = (await mainButton(page, path).boundingBox())!;
        expect(button.width, "button width").toBeCloseTo(card.inner, 0);
      });
    }

    for (const width of [768, 1280]) {
      test(`card is at most 400 px and centred at ${width} px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(path);
        const card = (await cardBox(page))!;
        expect(card, "card with own background").not.toBeNull();
        expect(card.width).toBeLessThanOrEqual(400);
        if (width === 1280) expect(card.width).toBe(400);
        expect(card.x + card.width / 2).toBeCloseTo(width / 2, 0);
        expect(card.padding).toBeGreaterThanOrEqual(20);
        expect(card.padding).toBeLessThanOrEqual(24);
      });
    }

    test("card: rounded, shadow, differs from the dotted background", async ({
      page,
    }) => {
      await page.goto(path);
      const card = (await cardBox(page))!;
      expect(card, "card with own background").not.toBeNull();
      expect(card.radius).toBeGreaterThan(0);
      expect(card.shadow).not.toBe("none");
      expect(card.bg).not.toBe(card.bodyBg);
      expect(`${card.bodyImage} ${card.mainImage}`).toContain(
        "radial-gradient",
      );
    });

    test("fields ≥ 44 px high with 16 px text, main button ≥ 48 px and rounded", async ({
      page,
    }) => {
      await page.goto(path);
      for (const field of [emailField(page), passwordField(page)]) {
        const box = (await field.boundingBox())!;
        expect(box.height, "field height").toBeGreaterThanOrEqual(44);
        const size = await field.evaluate((el) =>
          parseFloat(getComputedStyle(el).fontSize),
        );
        expect(size, "field font").toBeGreaterThanOrEqual(16);
      }
      const button = mainButton(page, path);
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      expect(
        await button.evaluate((el) =>
          parseFloat(getComputedStyle(el).borderTopLeftRadius),
        ),
      ).toBeGreaterThan(0);
    });

    test("H1 24–28 px, subtitle 16 px with contrast ≥ 4.5:1", async ({
      page,
    }) => {
      await page.goto(path);
      await expect(h1(page)).toHaveCount(1);
      const size = await h1(page).evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      );
      expect(size).toBeGreaterThanOrEqual(24);
      expect(size).toBeLessThanOrEqual(28);
      const sub = page.getByText(PAGES[path].sub.de, { exact: true });
      expect(
        await sub.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
      ).toBe(16);
      const { violations } = await new AxeBuilder({ page })
        .include("main")
        .withRules(["color-contrast"])
        .analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
    });

    test("readable text below the header ≥ 16 px, footer ≥ 14 px", async ({
      page,
    }) => {
      await page.goto(path);
      await expect(h1(page)).toBeVisible();
      const small = await page.evaluate(() => {
        const out: string[] = [];
        // The header (incl. the "DE ▾" pill, accepted by UX in #204) is exempt; the rule covers content below it.
        for (const el of Array.from(
          document.querySelectorAll("body *:not(header, header *)"),
        )) {
          const own = Array.from(el.childNodes).some(
            (n) => n.nodeType === 3 && n.textContent!.trim() !== "",
          );
          if (!own || (el as HTMLElement).offsetParent === null) continue;
          const min = el.closest("footer") ? 14 : 16;
          const size = parseFloat(getComputedStyle(el).fontSize);
          if (size < min)
            out.push(`${el.tagName} ${size}px "${el.textContent!.trim()}"`);
        }
        return out;
      });
      expect(small).toEqual([]);
    });

    test("390×844: email label visible without scrolling", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      await expect(mascot(page)).toBeVisible();
      await fullyInViewport(
        page,
        page.locator("main label").first(),
        "email label",
      );
    });

    test("320×568: email and password fields visible without scrolling", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(path);
      await expect(mascot(page)).toBeVisible();
      await fullyInViewport(page, emailField(page), "email field");
      await fullyInViewport(page, passwordField(page), "password field");
    });

    test("1280×720: everything up to the main button visible, block in the upper third", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(path);
      await fullyInViewport(page, mascot(page), "Möhrchen");
      await fullyInViewport(page, mainButton(page, path), "main button");
      const header = (await page.getByRole("banner").boundingBox())!;
      const img = (await mascot(page).boundingBox())!;
      const gap = img.y - (header.y + header.height);
      expect(gap, "header → Möhrchen").toBeGreaterThanOrEqual(32);
      expect(gap, "header → Möhrchen").toBeLessThanOrEqual(48);
      expect(img.y, "welcome block in upper third").toBeLessThan(720 / 3);
    });

    test("zoom 200 % (640×360): no horizontal scroll, Möhrchen ≤ 160 px, no clipped text", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 640, height: 360 });
      await page.goto(path);
      await expect(mascot(page)).toBeVisible();
      await noHorizontalScroll(page);
      expect((await mascot(page).boundingBox())!.height).toBeLessThanOrEqual(
        160,
      );
      const clipped = await page.evaluate(() =>
        Array.from(document.querySelectorAll("main *"))
          .filter((el) => {
            const s = getComputedStyle(el);
            return (
              s.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 1
            );
          })
          .map((el) => el.tagName),
      );
      expect(clipped).toEqual([]);
    });

    test("no horizontal scroll 320–1280, online and offline", async ({
      page,
      context,
    }) => {
      for (const offline of [false, true]) {
        await context.setOffline(offline);
        for (const width of [320, 360, 390, 768, 1280]) {
          await page.setViewportSize({ width, height: 800 });
          if (!offline) await page.goto(path);
          await expect(mascot(page)).toBeVisible();
          await noHorizontalScroll(page);
        }
      }
    });

    for (const lang of ["de", "en"] as const) {
      test(`texts and document.title in ${lang.toUpperCase()}`, async ({
        page,
      }) => {
        await page.goto(path);
        await switchTo(page, lang);
        const p = PAGES[path];
        await expect(h1(page)).toHaveText(p.h1[lang]);
        const kicker = page.getByText(p.kicker[lang], { exact: true });
        await expect(kicker).toBeVisible();
        const k = await kicker.evaluate((el) => ({
          heading: el.closest("h1,h2,h3,h4,h5,h6,[role=heading]") !== null,
          size: parseFloat(getComputedStyle(el).fontSize),
          color: getComputedStyle(el).color,
        }));
        expect(k.heading, "kicker is no heading").toBe(false);
        expect(k.size, "kicker font").toBe(16);
        const [r, g, b] = k.color.match(/\d+/g)!.map(Number);
        expect(b > g && r > g, `kicker violet: ${k.color}`).toBe(true);
        await expect(
          page.getByText(p.sub[lang], { exact: true }),
        ).toBeVisible();
        await expect(mainButton(page, path, lang)).toBeVisible();
        await expect(
          page.getByRole("link", { name: p.switchLink[lang] }),
        ).toBeVisible();
        await expect(page).toHaveTitle(p.title[lang]);
        // The form is named by the H1.
        await expect(page.getByRole("form", { name: p.h1[lang] })).toHaveCount(
          1,
        );
      });
    }

    test("language menu switches all texts at once and keeps the typed email", async ({
      page,
    }) => {
      await page.goto(path);
      await emailField(page).fill("moehrchen@example.org");
      await switchTo(page, "en");
      await expect(h1(page)).toHaveText(PAGES[path].h1.en);
      await expect(emailField(page, "en")).toHaveValue("moehrchen@example.org");
    });

    test("existing texts unchanged: Required. / Mindestens 8 Zeichen", async ({
      page,
    }) => {
      await page.goto(path);
      await expect(mascot(page)).toBeVisible();
      if (path === "/register") {
        await expect(page.getByText("Mindestens 8 Zeichen")).toBeVisible();
      }
      if (path === "/login") {
        await mainButton(page, path).click();
        await expect(page.getByText("Bitte ausfüllen.").first()).toBeVisible();
        await switchTo(page, "en");
        await mainButton(page, path, "en").click();
        await expect(page.getByText("Required.").first()).toBeVisible();
      }
    });

    test("on/offline: header 49 px, nothing moves, form usable with offline message", async ({
      page,
      context,
    }) => {
      await page.goto(path);
      await expect(mascot(page)).toBeVisible();
      expect((await page.getByRole("banner").boundingBox())!.height).toBe(49);
      const online = await layout(page);

      await context.setOffline(true);
      await expect(offlineBadge(page)).toBeVisible();
      expect((await page.getByRole("banner").boundingBox())!.height).toBe(49);
      expect(await layout(page)).toEqual(online);

      await emailField(page).fill("moehrchen@example.org");
      await passwordField(page).fill("e2e-Passwort-123");
      await mainButton(page, path).click();
      await expect(
        page.getByText(
          path === "/login"
            ? "Nicht angemeldet – offline."
            : "Konto nicht angelegt – offline.",
        ),
      ).toBeVisible();
      await context.setOffline(false);
      await expect(offlineBadge(page)).toBeHidden();
      const img = (await mascot(page).boundingBox())!;
      expect([img.x, img.y]).toEqual([online[0][1], online[0][2]]);
    });

    test("eye button 44×44 at the right inside the password field", async ({
      page,
    }) => {
      await page.goto(path);
      await expect(mascot(page)).toBeVisible();
      const field = (await passwordField(page).boundingBox())!;
      const eye = (await page
        .getByRole("button", { name: /Passwort (anzeigen|verbergen)/ })
        .boundingBox())!;
      expect(eye.width).toBeGreaterThanOrEqual(44);
      expect(eye.height).toBeGreaterThanOrEqual(44);
      expect(eye.x + eye.width).toBeCloseTo(field.x + field.width, -1);
      expect(eye.y).toBeGreaterThanOrEqual(field.y - 1);
      expect(eye.y + eye.height).toBeLessThanOrEqual(
        field.y + field.height + 1,
      );
    });

    test("after a failed attempt the error sits below the field, Möhrchen stays", async ({
      page,
    }) => {
      await page.goto(path);
      await expect(mascot(page)).toBeVisible();
      const before = (await mascot(page).boundingBox())!;
      if (path === "/register") {
        await emailField(page).fill("moehrchen@example.org");
        await passwordField(page).fill("kurz");
      }
      await mainButton(page, path).click();
      const field = path === "/login" ? emailField(page) : passwordField(page);
      await expect(field).toHaveAttribute("aria-invalid", "true");
      const error = page.locator(
        `#${path === "/login" ? "login-email" : "register-password"}-error`,
      );
      await expect(error).toBeVisible();
      const f = (await field.boundingBox())!;
      const e = (await error.boundingBox())!;
      expect(e.y).toBeGreaterThanOrEqual(f.y + f.height - 1);
      expect(e.y - (f.y + f.height)).toBeLessThanOrEqual(16);
      expect(
        await field.evaluate((el) => getComputedStyle(el).borderTopColor),
      ).toMatch(/rgb\((1\d\d|2\d\d), \d{1,2}, \d{1,2}\)/);
      expect(await mascot(page).boundingBox()).toEqual(before);
    });

    for (const offline of [false, true]) {
      test(`tab order ${offline ? "offline" : "online"}`, async ({
        page,
        context,
      }) => {
        await page.goto(path);
        await expect(mascot(page)).toBeVisible();
        if (offline) {
          await context.setOffline(true);
          await expect(offlineBadge(page)).toBeVisible();
        }
        const expected = [
          "logo",
          ...(offline ? ["offline"] : []),
          "language",
          "email",
          "password",
          "eye",
          ...(path === "/register" ? ["privacy"] : []),
          "submit",
          "switch",
          "footer",
        ];
        const seen: string[] = [];
        await page.locator("body").focus();
        for (let i = 0; i < 14 && seen.at(-1) !== "footer"; i++) {
          await page.keyboard.press("Tab");
          const id = await page.evaluate(() => {
            const el = document.activeElement as HTMLElement | null;
            if (!el) return "none";
            if (el.closest("footer")) return "footer";
            if (el.closest("header")) {
              if (el.closest(".brand")) return "logo";
              if (
                /offline/i.test(
                  el.getAttribute("aria-label") ?? el.textContent ?? "",
                )
              )
                return "offline";
              if (/^(DE|EN)\b/.test(el.textContent!.trim())) return "language";
              return `header:${el.textContent!.trim()}`;
            }
            if (el.matches('img, [src*="moehrchen"]')) return "mascot";
            if (el.matches('input[type="email"]')) return "email";
            if (el.matches('input[autocomplete$="password"]'))
              return "password";
            if (el.closest("form") && el.matches('button[type="button"]'))
              return "eye";
            if (el.matches('button[type="submit"]')) return "submit";
            if (
              el.matches("a") &&
              /privacy|datenschutz/.test(el.getAttribute("href") ?? "")
            )
              return "privacy";
            if (el.matches("a")) return "switch";
            return `${el.tagName}:${el.textContent!.trim()}`;
          });
          seen.push(id);
        }
        expect(seen).toEqual(expected);
      });
    }

    test("focus ring ≥ 2 px on every focusable element", async ({ page }) => {
      await page.goto(path);
      await expect(mascot(page)).toBeVisible();
      const thin: string[] = [];
      await page.locator("body").focus();
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press("Tab");
        const ring = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          // The language button draws its ring on its pill, not on the hit area.
          const s = getComputedStyle(
            el.querySelector<HTMLElement>(".language-pill") ?? el,
          );
          const outline =
            s.outlineStyle !== "none" ? parseFloat(s.outlineWidth) : 0;
          const shadow = /(\d+(\.\d+)?)px\)?$/.exec(s.boxShadow)?.[1];
          return {
            name: `${el.tagName} ${el.textContent!.trim()}`,
            width: Math.max(outline, shadow ? parseFloat(shadow) : 0),
            inFooter: el.closest("footer") !== null,
          };
        });
        if (ring.width < 2) thin.push(`${ring.name}: ${ring.width}`);
        if (ring.inFooter) break;
      }
      expect(thin).toEqual([]);
    });

    for (const lang of ["de", "en"] as const) {
      for (const offline of [false, true]) {
        test(`axe 0 violations ${lang.toUpperCase()} ${offline ? "offline" : "online"}`, async ({
          page,
          context,
        }) => {
          await page.goto(path);
          await switchTo(page, lang);
          await expect(h1(page)).toHaveText(PAGES[path].h1[lang]);
          if (offline) {
            await context.setOffline(true);
            await expect(
              page.getByRole("banner").getByRole("button", {
                name: /offline/i,
              }),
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
}

// The expired-session hint sits in the 960 px column but belongs to the centred welcome block:
// it must line up with the card at every width, not hang at the left edge on wide screens.
test("expired-session hint is centred on the card on wide and narrow screens", async ({
  page,
}) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 360, height: 740 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/login?expired=1");
    const hint = page
      .getByRole("status")
      .filter({ hasText: "Du wurdest abgemeldet" });
    await expect(hint).toBeVisible();
    const where = `at ${viewport.width} px`;
    const box = (await hint.boundingBox())!;
    const card = (await page.locator("main form").boundingBox())!;
    const heading = (await h1(page).boundingBox())!;
    const centre = (b: { x: number; width: number }) => b.x + b.width / 2;
    expect(
      await hint.evaluate((el) => getComputedStyle(el).textAlign),
      `text-align ${where}`,
    ).toBe("center");
    expect(box.width, `width ${where}`).toBeLessThanOrEqual(card.width + 1);
    expect(
      Math.abs(centre(box) - centre(card)),
      `centre of card ${where}`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(centre(box) - centre(heading)),
      `centre of heading ${where}`,
    ).toBeLessThanOrEqual(1);
    await noHorizontalScroll(page);
  }
});
