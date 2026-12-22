import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  register,
  uniqueEmail,
} from "./helpers";

// #173: account menu at the avatar (style B). UX requirement of 11.12.2026 plus
// Roger's decision: "Abmelden" is always active; offline it ends the local session,
// deletes the offline copy and sends no request to the server.

type Lang = "de" | "en";
const WIDTHS = [320, 360, 390, 480, 768, 1280];
const LONG_EMAIL = () =>
  `sehr-lange-adresse-fuer-den-umbruchtest-${Date.now().toString().slice(-7)}@beispiel-domain.example.org`;

const T = {
  menu: { de: "Konto-Menü", en: "Account menu" },
  account: { de: "Konto", en: "Account" },
  privacy: { de: "Datenschutz", en: "Privacy" },
  imprint: { de: "Impressum", en: "Legal notice" },
  about: { de: "Über Jausi (neuer Tab)", en: "About Jausi (new tab)" },
  signOut: { de: "Abmelden", en: "Sign out" },
  email: { de: "E-Mail-Adresse", en: "Email address" },
} as const;
const ENTRIES = ["account", "privacy", "imprint"] as const;
const TARGET = {
  account: "/account",
  privacy: "/privacy",
  imprint: "/imprint",
};

function header(page: Page): Locator {
  return page.getByRole("banner");
}
function avatarButton(page: Page, lang: Lang = "de"): Locator {
  return header(page).getByRole("button", { name: T.menu[lang], exact: true });
}
/** The menu container, found through aria-controls of the avatar button. */
async function menu(page: Page, lang: Lang = "de"): Promise<Locator> {
  const id = await avatarButton(page, lang).getAttribute("aria-controls");
  expect(id, "aria-controls of the avatar button").toBeTruthy();
  return page.locator(`[id="${id}"]`);
}
function entry(m: Locator, key: (typeof ENTRIES)[number], lang: Lang = "de") {
  return m.getByRole("link", { name: T[key][lang], exact: true });
}
function about(m: Locator, lang: Lang = "de") {
  return m.getByRole("link", { name: T.about[lang], exact: true });
}
function signOut(m: Locator, lang: Lang = "de") {
  return m.getByRole("button", { name: T.signOut[lang], exact: true });
}
async function openMenu(page: Page, lang: Lang = "de"): Promise<Locator> {
  await avatarButton(page, lang).click();
  const m = await menu(page, lang);
  await expect(m).toBeVisible();
  return m;
}
async function box(l: Locator) {
  const b = (await l.boundingBox())!;
  return {
    x: Math.round(b.x),
    y: Math.round(b.y),
    w: Math.round(b.width),
    h: Math.round(b.height),
  };
}
async function noHorizontalScroll(page: Page, what: string) {
  const s = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  expect(s.sw, `${what}: scrollWidth <= innerWidth`).toBeLessThanOrEqual(s.iw);
}
async function signedIn(page: Page, lang: Lang, email = uniqueEmail()) {
  await register(page, email);
  if (lang === "en") await chooseLanguage(page, "English");
  return email;
}
async function isFocused(l: Locator) {
  return l.evaluate((el) => el === document.activeElement);
}
function pageNames(page: Page) {
  return page.evaluate(() => {
    const out: { name: string; href: string | null; role: string }[] = [];
    for (const el of document.querySelectorAll("a[href], button")) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 && b.height === 0) continue;
      const name = (
        el.getAttribute("aria-label") ?? (el as HTMLElement).innerText
      ).trim();
      out.push({
        name,
        role: el.tagName === "A" ? "link" : "button",
        href: el.getAttribute("href"),
      });
    }
    return out;
  });
}

test.describe("#173 avatar button", () => {
  for (const lang of ["de", "en"] as const) {
    test(`44x44 at the right edge, name and aria attributes, alt="" (${lang})`, async ({
      page,
    }) => {
      await signedIn(page, lang);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 720 });
        await page.goto("/recipes");
        const btn = avatarButton(page, lang);
        await expect(btn, `${width}`).toBeVisible();
        const b = await box(btn);
        expect(b.w, `${width}: width`).toBe(44);
        expect(b.h, `${width}: height`).toBe(44);
        expect(width - (b.x + b.w), `${width}: right gap`).toBe(16);
        await expect(btn).toHaveAttribute("aria-expanded", "false");
        await expect(btn).toHaveAttribute("aria-controls", /.+/);
        const imgs = btn.locator("img");
        for (const img of await imgs.all())
          await expect(img).toHaveAttribute("alt", "");
        await expect(btn).toHaveAccessibleName(T.menu[lang]);
        // No more plain "Konto" link in the header.
        await expect(
          header(page).getByRole("link", {
            name: T.account[lang],
            exact: true,
          }),
        ).toHaveCount(0);
      }
    });
  }

  test("signed out: no avatar and no menu", async ({ page }) => {
    for (const path of ["/login", "/register", "/privacy", "/imprint"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(avatarButton(page), path).toHaveCount(0);
      await expect(page.getByRole("region", { name: T.menu.de })).toHaveCount(
        0,
      );
    }
  });

  test("empty state: initial of the email, white on violet", async ({
    page,
  }) => {
    await signedIn(page, "de", `q${uniqueEmail()}`);
    const btn = avatarButton(page);
    await expect(btn).toHaveText("Q");
    const s = await btn.evaluate((el) => {
      const inner = (el.querySelector("*") as HTMLElement) ?? el;
      const st = getComputedStyle(inner);
      const bt = getComputedStyle(el);
      return {
        color: st.color,
        bg: [st.backgroundColor, bt.backgroundColor],
      };
    });
    expect(s.color).toBe("rgb(255, 255, 255)");
    expect(s.bg).toContain("rgb(107, 76, 154)");
  });
});

test.describe("#173 menu content and names", () => {
  for (const lang of ["de", "en"] as const) {
    test(`order, exact names, targets, no language choice (${lang})`, async ({
      page,
    }) => {
      const email = await signedIn(page, lang);
      await page.goto("/recipes");
      const m = await openMenu(page, lang);
      await expect(avatarButton(page, lang)).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      // Disclosure region, not role=menu.
      await expect(m).not.toHaveAttribute("role", "menu");
      await expect(m).toHaveAttribute("aria-label", T.menu[lang]);
      await expect(m.locator('[role="menu"], [role="menuitem"]')).toHaveCount(
        0,
      );
      // Head: 40 px avatar and the email.
      await expect(m.getByText(email, { exact: true })).toBeVisible();
      const controls = m.locator("a[href], button");
      await expect(controls).toHaveCount(5);
      const names = await controls.evaluateAll((els) =>
        els.map((e) =>
          (e.getAttribute("aria-label") ?? (e as HTMLElement).innerText).trim(),
        ),
      );
      expect(names).toEqual([
        T.account[lang],
        T.privacy[lang],
        T.imprint[lang],
        T.about[lang],
        T.signOut[lang],
      ]);
      for (const k of ENTRIES)
        await expect(entry(m, k, lang)).toHaveAttribute("href", TARGET[k]);
      // Separator before sign-out.
      await expect(m.locator('hr, [role="separator"]')).toHaveCount(1);
      await expect(m.getByText(/^(DE|EN|Deutsch|English)$/)).toHaveCount(0);
      // Sheet grip, if any, is hidden from screen readers.
      const grips = m.locator(".grip, [class*='handle'], [class*='grip']");
      for (const g of await grips.all())
        await expect(g).toHaveAttribute("aria-hidden", "true");
      // Each entry >= 48 px, full row, 16 px text.
      const mb = await box(m);
      for (const c of await controls.all()) {
        const b = await box(c);
        expect(b.h, "entry height").toBeGreaterThanOrEqual(48);
        expect(b.w, "full row").toBeGreaterThanOrEqual(mb.w - 2 * 16 - 1);
        expect(
          await c.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
        ).toBe(16);
      }
    });
  }

  test("avatar 40 px in the menu head", async ({ page }) => {
    await signedIn(page, "de");
    const m = await openMenu(page);
    const head = m.locator("img, [class*='avatar']").first();
    const b = await box(head);
    expect(b.w).toBe(40);
    expect(b.h).toBe(40);
  });

  test("no footer when signed in; no other duplicate names", async ({
    page,
  }) => {
    await signedIn(page, "de");
    for (const path of ["/pantry", "/recipes", "/account"]) {
      await page.goto(path);
      await expect(page.getByRole("contentinfo"), path).toHaveCount(0);
      await openMenu(page);
      const list = await pageNames(page);
      const byName = new Map<string, Set<string>>();
      for (const e of list) {
        if (!e.name) continue;
        const set = byName.get(e.name) ?? new Set();
        set.add(`${e.role}:${e.href ?? ""}`);
        byName.set(e.name, set);
      }
      for (const [name, targets] of byName)
        expect(targets.size, `${path}: '${name}' with different targets`).toBe(
          1,
        );
      await page.keyboard.press("Escape");
    }
  });
});

test.describe("#173 layout: sheet below 480, popover from 480", () => {
  for (const lang of ["de", "en"] as const) {
    test(`placement, header still, no scroll (${lang})`, async ({ page }) => {
      test.setTimeout(120_000);
      await signedIn(page, lang);
      for (const width of WIDTHS) {
        const height = 720;
        await page.setViewportSize({ width, height });
        await page.goto("/recipes");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const before = {
          header: await box(header(page)),
          avatar: await box(avatarButton(page, lang)),
          lang: await box(
            header(page).getByRole("button", { name: /^(DE|EN)/ }),
          ),
        };
        expect(before.header.h, `${width}: header height`).toBe(61);
        const bottomNav = page.locator(".main-nav--bar");
        const navBefore = (await bottomNav.count())
          ? await box(bottomNav.first())
          : null;
        const scrollBefore = await page.evaluate(() => window.scrollY);
        const m = await openMenu(page, lang);
        const mb = await box(m);
        if (width < 480) {
          expect(mb.x, `${width}: sheet left`).toBe(0);
          expect(mb.w, `${width}: sheet full width`).toBe(width);
          expect(mb.y + mb.h, `${width}: sheet at bottom`).toBe(height);
          expect(mb.h, `${width}: sheet max 70%`).toBeLessThanOrEqual(
            Math.round(height * 0.7),
          );
          if (navBefore)
            expect(
              await box(bottomNav.first()),
              `${width}: nav not moved`,
            ).toEqual(navBefore);
        } else {
          expect(mb.w, `${width}: popover width`).toBeGreaterThanOrEqual(240);
          expect(mb.w, `${width}: popover width`).toBeLessThanOrEqual(280);
          expect(mb.x + mb.w, `${width}: right aligned under avatar`).toBe(
            before.avatar.x + before.avatar.w,
          );
          expect(mb.y, `${width}: 8 px below avatar`).toBe(
            before.avatar.y + before.avatar.h + 8,
          );
          expect(mb.x).toBeGreaterThanOrEqual(0);
          expect(mb.y + mb.h).toBeLessThanOrEqual(height);
        }
        expect(await box(header(page)), `${width}: header open`).toEqual(
          before.header,
        );
        expect(await box(avatarButton(page, lang)), `${width}: avatar`).toEqual(
          before.avatar,
        );
        expect(
          await box(header(page).getByRole("button", { name: /^(DE|EN)/ })),
          `${width}: language`,
        ).toEqual(before.lang);
        await noHorizontalScroll(page, `${lang} ${width} open`);
        await page.mouse.wheel(0, 400);
        expect(
          await page.evaluate(() => window.scrollY),
          `${width}: page behind does not scroll`,
        ).toBe(scrollBefore);
        await page.keyboard.press("Escape");
        await expect(m).toBeHidden();
        expect(await box(header(page)), `${width}: header closed`).toEqual(
          before.header,
        );
        await noHorizontalScroll(page, `${lang} ${width} closed`);
      }
    });
  }

  test("long email wraps in the menu head, max 3 lines, no ellipsis", async ({
    page,
  }) => {
    const email = LONG_EMAIL();
    expect(email.length).toBe(75);
    await signedIn(page, "de", email);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 720 });
      await page.goto("/recipes");
      const m = await openMenu(page);
      const text = m.getByText(email, { exact: true });
      await expect(text).toBeVisible();
      const s = await text.evaluate((el) => {
        const st = getComputedStyle(el);
        const lh = parseFloat(st.lineHeight) || parseFloat(st.fontSize) * 1.2;
        return {
          wrap: st.overflowWrap,
          ellipsis: st.textOverflow,
          lines: Math.round(el.getBoundingClientRect().height / lh),
          clipped: el.scrollWidth > el.clientWidth,
        };
      });
      expect(s.wrap, `${width}`).toBe("anywhere");
      expect(s.ellipsis, `${width}`).not.toBe("ellipsis");
      expect(s.clipped, `${width}`).toBe(false);
      expect(s.lines, `${width}: lines`).toBeLessThanOrEqual(3);
      await noHorizontalScroll(page, `${width} long email`);
      await page.keyboard.press("Escape");
    }
  });

  test("zoom 200 % (640x360): menu fully reachable", async ({ page }) => {
    await signedIn(page, "de");
    await page.setViewportSize({ width: 640, height: 360 });
    await page.goto("/recipes");
    const m = await openMenu(page);
    await signOut(m).scrollIntoViewIfNeeded();
    await expect(signOut(m)).toBeInViewport();
    await noHorizontalScroll(page, "640x360");
  });
});

test.describe("#173 keyboard and focus", () => {
  for (const key of ["Enter", " "] as const) {
    test(`opens with ${key === " " ? "Space" : key}, focus on 'Konto'`, async ({
      page,
    }) => {
      await signedIn(page, "de");
      await page.goto("/recipes");
      await avatarButton(page).focus();
      await page.keyboard.press(key);
      const m = await menu(page);
      await expect(m).toBeVisible();
      await expect(entry(m, "account")).toBeFocused();
    });
  }

  test("click opens with focus on 'Konto'; hover does not open", async ({
    page,
  }) => {
    await signedIn(page, "de");
    await page.goto("/recipes");
    await avatarButton(page).hover();
    await expect(avatarButton(page)).toHaveAttribute("aria-expanded", "false");
    const m = await openMenu(page);
    await expect(entry(m, "account")).toBeFocused();
  });

  for (const width of [390, 1280]) {
    test(`tab order and focus trap / leave at ${width} px`, async ({
      page,
    }) => {
      await signedIn(page, "de");
      await page.setViewportSize({ width, height: 720 });
      await page.goto("/recipes");
      const m = await openMenu(page);
      const order = [
        entry(m, "account"),
        entry(m, "privacy"),
        entry(m, "imprint"),
        about(m),
        signOut(m),
      ];
      await expect(order[0]).toBeFocused();
      for (const next of order.slice(1)) {
        await page.keyboard.press("Tab");
        await expect(next).toBeFocused();
      }
      await page.keyboard.press("Tab");
      if (width < 480) {
        await expect(order[0], "sheet traps focus").toBeFocused();
        await page.keyboard.press("Shift+Tab");
        await expect(order[4]).toBeFocused();
      } else {
        await expect(m, "popover closes on leave").toBeHidden();
        await expect(avatarButton(page)).toHaveAttribute(
          "aria-expanded",
          "false",
        );
        const inMenu = await m.evaluate((el) =>
          el.contains(document.activeElement),
        );
        expect(inMenu).toBe(false);
        expect(await isFocused(avatarButton(page))).toBe(false);
        expect(
          await page.evaluate(() => document.activeElement !== document.body),
          "focus on the next element of the page",
        ).toBe(true);
      }
    });
  }

  for (const width of [390, 1280]) {
    for (const how of ["Escape", "outside", "avatar"] as const) {
      test(`closes with ${how} at ${width} px, focus back on the avatar`, async ({
        page,
      }) => {
        await signedIn(page, "de");
        await page.setViewportSize({ width, height: 720 });
        await page.goto("/recipes");
        const m = await openMenu(page);
        if (how === "Escape") await page.keyboard.press("Escape");
        else if (how === "outside") await page.mouse.click(5, 300);
        else await avatarButton(page).click();
        await expect(m).toBeHidden();
        await expect(avatarButton(page)).toHaveAttribute(
          "aria-expanded",
          "false",
        );
        await expect(avatarButton(page)).toBeFocused();
      });
    }
  }

  for (const k of ENTRIES) {
    test(`choosing '${T[k].de}' navigates and focuses the page start`, async ({
      page,
    }) => {
      await signedIn(page, "de");
      await page.goto("/recipes");
      const m = await openMenu(page);
      await entry(m, k).click();
      await expect(page).toHaveURL(new RegExp(`${TARGET[k]}$`));
      await expect(m).toBeHidden();
      const focusOk = await page.evaluate(() => {
        const a = document.activeElement;
        return (
          a === document.body || a?.tagName === "H1" || a?.tagName === "MAIN"
        );
      });
      expect(focusOk, "focus like any page change").toBe(true);
    });
  }

  for (const lang of ["de", "en"] as const) {
    test(`sign out leads to /login with focus on the email field (${lang})`, async ({
      page,
    }) => {
      await signedIn(page, lang);
      await page.goto("/recipes");
      const m = await openMenu(page, lang);
      await signOut(m, lang).click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByLabel(T.email[lang])).toBeFocused();
    });
  }

  test("visible focus ring on every entry, contrast >= 3:1", async ({
    page,
  }) => {
    await signedIn(page, "de");
    await page.goto("/recipes");
    const m = await openMenu(page);
    for (const c of [
      entry(m, "account"),
      entry(m, "privacy"),
      entry(m, "imprint"),
      about(m),
      signOut(m),
    ]) {
      await expect(c).toBeFocused();
      const ring = await c.evaluate((el) => {
        const s = getComputedStyle(el);
        return {
          width: parseFloat(s.outlineWidth),
          style: s.outlineStyle,
          shadow: s.boxShadow,
        };
      });
      expect(
        (ring.style !== "none" && ring.width >= 2) || ring.shadow !== "none",
        "focus ring",
      ).toBe(true);
      await page.keyboard.press("Tab");
    }
  });
});

test.describe("#173 offline", () => {
  test("menu opens and all entries work offline", async ({ page, context }) => {
    await signedIn(page, "de");
    await page.goto("/account");
    await page.goto("/privacy");
    await page.goto("/imprint");
    await page.goto("/recipes");
    const online = await box(avatarButton(page));
    await context.setOffline(true);
    await expect(avatarButton(page)).toBeEnabled();
    expect(await box(avatarButton(page)), "avatar still").toEqual(online);
    for (const k of ENTRIES) {
      const m = await openMenu(page);
      await expect(entry(m, k)).toBeEnabled();
      await entry(m, k).click();
      await expect(page).toHaveURL(new RegExp(`${TARGET[k]}$`));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    const m = await openMenu(page);
    await expect(signOut(m)).toBeEnabled();
    await expect(signOut(m)).not.toHaveAttribute("aria-disabled", "true");
  });

  test("sign out offline: no server request, copy deleted, /login without error, sign in again online", async ({
    page,
    context,
  }) => {
    const email = await signedIn(page, "de");
    await addIngredient(page, "Reis");
    await page.goto("/recipes");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            Object.keys(localStorage).filter((k) => k.includes("offline"))
              .length,
        ),
      )
      .toBeGreaterThan(0);
    await context.setOffline(true);
    const sessionCalls: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/session") && r.method() === "DELETE")
        sessionCalls.push(r.url());
    });
    const m = await openMenu(page);
    await signOut(m).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByLabel(T.email.de)).toBeFocused();
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(sessionCalls, "no server call offline").toEqual([]);
    expect(
      await page.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.includes("offline")),
      ),
    ).toEqual([]);
    await page.goBack();
    await expect(page.getByText("Reis", { exact: true })).toHaveCount(0);
    await page.goto("/recipes");
    await expect(page).toHaveURL(/\/login$/);
    await context.setOffline(false);
    await page.getByLabel(T.email.de).fill(email);
    await page.getByLabel("Passwort", { exact: true }).fill("e2e-Passwort-123");
    await page.getByRole("button", { name: "Anmelden" }).click();
    await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  });

  for (const lang of ["de", "en"] as const) {
    test(`sign out online with server error: status on /login (${lang})`, async ({
      page,
    }) => {
      await signedIn(page, lang);
      await page.route("**/api/session", (route) =>
        route.request().method() === "DELETE"
          ? route.fulfill({ status: 500, body: "" })
          : route.continue(),
      );
      await page.goto("/recipes");
      const m = await openMenu(page, lang);
      await signOut(m, lang).click();
      await expect(page).toHaveURL(/\/login$/);
      const status = page.getByRole("status").filter({
        hasText:
          lang === "de"
            ? "Abmelden hat nicht geklappt. Du wurdest auf diesem Gerät trotzdem abgemeldet."
            : "Sign-out didn’t reach the server. You’ve been signed out on this device anyway.",
      });
      await expect(status).toHaveCount(1);
      // A card between the welcome block and the sign-in card.
      await expect(status).toBeVisible();
      expect((await box(status)).y).toBeLessThan(
        (await box(page.locator("main form.auth-card"))).y,
      );
    });
  }
});

test.describe("#173 axe", () => {
  for (const lang of ["de", "en"] as const) {
    for (const width of [390, 1280]) {
      test(`menu closed and open, online and offline (${lang}, ${width})`, async ({
        page,
        context,
      }) => {
        await signedIn(page, lang);
        await page.setViewportSize({ width, height: 720 });
        await page.goto("/recipes");
        for (const offline of [false, true]) {
          await context.setOffline(offline);
          for (const open of [false, true]) {
            if (open) await openMenu(page, lang);
            const { violations } = await new AxeBuilder({ page })
              .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
              .withRules(["label-content-name-mismatch"])
              .analyze();
            expect(
              violations.map((v) => v.id),
              `${lang} ${width} offline=${offline} open=${open}`,
            ).toEqual([]);
            if (open) await page.keyboard.press("Escape");
          }
        }
      });
    }
  }
});
