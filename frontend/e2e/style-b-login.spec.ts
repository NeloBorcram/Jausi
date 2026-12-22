import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { chooseLanguage, offlineBadge } from "./helpers";

// #172 part 2: login and register with Möhrchen in the welcome block: texts in both languages,
// layout from phone to desktop, offline, keyboard and axe. The password toggle has its own file.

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

/** Tabs from the top of the page to the footer: what gets the focus, and rings under 2 px. */
async function tabThrough(page: Page) {
  const order: string[] = [];
  const thin: string[] = [];
  for (let i = 0; i < 14 && order.at(-1) !== "footer"; i++) {
    await page.keyboard.press("Tab");
    const { id, ring } = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const name = () => {
        const text = el.textContent!.trim();
        const href = el.getAttribute("href") ?? "";
        if (el.closest("footer")) return "footer";
        if (el.closest("header")) {
          if (el.closest(".brand")) return "logo";
          if (/offline/i.test(el.getAttribute("aria-label") ?? text))
            return "offline";
          if (/^(DE|EN)\b/.test(text)) return "language";
          return `header:${text}`;
        }
        if (el.matches('input[type="email"]')) return "email";
        if (el.matches('input[autocomplete$="password"]')) return "password";
        if (el.matches('form button[type="button"]')) return "eye";
        if (el.matches('button[type="submit"]')) return "submit";
        if (el.matches("a") && /privacy|datenschutz/.test(href))
          return "privacy";
        if (el.matches("a")) return "switch";
        return `${el.tagName}:${text}`;
      };
      // The language button draws its ring on its pill, not on the hit area.
      const s = getComputedStyle(el.querySelector(".language-pill") ?? el);
      const outline =
        s.outlineStyle !== "none" ? parseFloat(s.outlineWidth) : 0;
      const shadow = /(\d+(\.\d+)?)px\)?$/.exec(s.boxShadow)?.[1];
      return {
        id: name(),
        ring: Math.max(outline, shadow ? parseFloat(shadow) : 0),
      };
    });
    order.push(id);
    if (ring < 2) thin.push(`${id}: ${ring}`);
  }
  return { order, thin };
}

async function expectNoAxeViolations(page: Page, state: string) {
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
}

/** Positions of the header and of everything in the welcome block and the form. */
async function layout(page: Page) {
  return page.evaluate(() =>
    Array.from(
      document.querySelectorAll(
        "body header, main img, main h1, main p, main form, main input, main button",
      ),
    ).map((el) => {
      const r = el.getBoundingClientRect();
      return [el.tagName, r.x, r.y, r.width, r.height];
    }),
  );
}

for (const path of PATHS) {
  test.describe(path, () => {
    test("texts, title and form name in German and English, the typed email stays", async ({
      page,
    }) => {
      const p = PAGES[path];
      await page.goto(path);
      // Möhrchen is decorative.
      await expect(mascot(page)).toHaveCount(1);
      await expect(mascot(page)).toHaveAttribute("alt", "");
      await emailField(page).fill("moehrchen@example.org");
      for (const lang of ["de", "en"] as const) {
        await switchTo(page, lang);
        await expect(h1(page)).toHaveCount(1);
        await expect(h1(page)).toHaveText(p.h1[lang]);
        for (const text of [p.kicker[lang], p.sub[lang]])
          await expect(page.getByText(text, { exact: true })).toBeVisible();
        await expect(mainButton(page, path, lang)).toBeVisible();
        await expect(
          page.getByRole("link", { name: p.switchLink[lang] }),
        ).toBeVisible();
        await expect(page).toHaveTitle(p.title[lang]);
        // The form is named by the H1.
        await expect(page.getByRole("form", { name: p.h1[lang] })).toHaveCount(
          1,
        );
        if (path === "/register" && lang === "de")
          await expect(page.getByText("Mindestens 8 Zeichen")).toBeVisible();
        await expect(emailField(page, lang)).toHaveValue(
          "moehrchen@example.org",
        );
      }
    });

    // 640×360 is 1280×720 at 200 % zoom.
    test("layout at 320, 360, 640×360 and 1280 px: no side scroll, nothing overlaps or is cut off", async ({
      page,
    }) => {
      for (const [width, height] of [
        [320, 568],
        [360, 740],
        [640, 360],
        [1280, 720],
      ]) {
        const where = `at ${width} px`;
        await page.setViewportSize({ width, height });
        await page.goto(path);
        await expect(mascot(page)).toBeVisible();
        await noHorizontalScroll(page);

        const blocks = [
          page.getByRole("banner"),
          mascot(page),
          page.getByText(PAGES[path].kicker.de, { exact: true }),
          h1(page),
          page.getByText(PAGES[path].sub.de, { exact: true }),
          page.locator("main form"),
          page.getByRole("link", { name: PAGES[path].switchLink.de }),
        ];
        let bottom = 0;
        for (const [i, block] of blocks.entries()) {
          const box = (await block.boundingBox())!;
          expect(box.y, `block ${i} ${where}`).toBeGreaterThanOrEqual(bottom);
          bottom = box.y + box.height;
        }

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
        expect(clipped, `cut off ${where}`).toEqual([]);

        for (const field of [emailField(page), passwordField(page)]) {
          const box = (await field.boundingBox())!;
          expect(box.height, `field ${where}`).toBeGreaterThanOrEqual(44);
          // Below 16 px iOS zooms into the page when the field gets the focus.
          const size = await field.evaluate((el) =>
            parseFloat(getComputedStyle(el).fontSize),
          );
          expect(size, `field font ${where}`).toBeGreaterThanOrEqual(16);
        }
        const button = (await mainButton(page, path).boundingBox())!;
        expect(button.height, `button ${where}`).toBeGreaterThanOrEqual(44);

        // The form can be started without scrolling.
        if (width === 320) {
          await fullyInViewport(page, emailField(page), "email field");
          await fullyInViewport(page, passwordField(page), "password field");
        }
        if (width === 1280)
          await fullyInViewport(page, mainButton(page, path), "main button");
      }
    });

    test("going offline moves nothing; submitting shows the offline message", async ({
      page,
      context,
    }) => {
      const measure = async () => {
        const out = [];
        for (const width of [320, 1280]) {
          await page.setViewportSize({ width, height: 800 });
          await noHorizontalScroll(page);
          out.push(await layout(page));
        }
        return out;
      };
      await page.goto(path);
      await expect(mascot(page)).toBeVisible();
      const online = await measure();

      await context.setOffline(true);
      await expect(offlineBadge(page)).toBeVisible();
      expect(await measure()).toEqual(online);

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
    });

    test("tab order online and offline, focus ring on every element", async ({
      page,
      context,
    }) => {
      for (const offline of [false, true]) {
        await page.goto(path);
        await expect(mascot(page)).toBeVisible();
        if (offline) {
          await context.setOffline(true);
          await expect(offlineBadge(page)).toBeVisible();
        }
        const { order, thin } = await tabThrough(page);
        expect(order, offline ? "offline" : "online").toEqual([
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
        ]);
        if (!offline) expect(thin, "focus ring under 2 px").toEqual([]);
      }
    });

    test("axe finds no violations in German, English and offline", async ({
      page,
      context,
    }) => {
      await page.goto(path);
      await expect(h1(page)).toHaveText(PAGES[path].h1.de);
      await expectNoAxeViolations(page, "German");
      await switchTo(page, "en");
      await expect(h1(page)).toHaveText(PAGES[path].h1.en);
      await expectNoAxeViolations(page, "English");
      await context.setOffline(true);
      await expect(offlineBadge(page, "en")).toBeVisible();
      await expectNoAxeViolations(page, "English, offline");
    });
  });
}

// The register form has the same check in password-toggle.spec.ts.
test("login: an empty form shows the error below the field, in both languages", async ({
  page,
}) => {
  await page.goto("/login");
  await mainButton(page, "/login").click();
  await expect(emailField(page)).toHaveAttribute("aria-invalid", "true");
  const error = page.locator("#login-email-error");
  await expect(error).toHaveText("Bitte ausfüllen.");
  const field = (await emailField(page).boundingBox())!;
  const below = (await error.boundingBox())!.y - (field.y + field.height);
  expect(below).toBeGreaterThanOrEqual(-1);
  expect(below).toBeLessThanOrEqual(16);

  await switchTo(page, "en");
  await mainButton(page, "/login", "en").click();
  await expect(error).toHaveText("Required.");
});
