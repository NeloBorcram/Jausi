import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addIngredient,
  chooseLanguage,
  offlineBadge,
  register,
  uniqueEmail,
  waitForServiceWorker,
} from "./helpers";

// #173: account menu at the avatar: a sheet below 480 px, a popover from there.
// Roger's decision: "Abmelden" is always active; offline it ends the local session,
// deletes the offline copy and sends no request to the server.

type Lang = "de" | "en";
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
/** Exact names of all links and buttons of the menu, in their order. */
async function expectEntryNames(m: Locator, lang: Lang) {
  const names = await m
    .locator("a[href], button")
    .evaluateAll((els) =>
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
}
async function expectFocusRing(l: Locator) {
  const ring = await l.evaluate((el) => {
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

test("signed out: no avatar and no menu", async ({ page }) => {
  for (const path of ["/login", "/register", "/privacy", "/imprint"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(avatarButton(page), path).toHaveCount(0);
    await expect(page.getByRole("region", { name: T.menu.de })).toHaveCount(0);
  }
});

test.describe("#173 menu content and names", () => {
  test("order, exact names, targets, no language choice", async ({ page }) => {
    const email = await signedIn(page, "de");
    await page.goto("/recipes");
    await expect(avatarButton(page)).toHaveAttribute("aria-expanded", "false");
    // No more plain "Konto" link in the header.
    await expect(
      header(page).getByRole("link", { name: T.account.de, exact: true }),
    ).toHaveCount(0);
    const m = await openMenu(page);
    await expect(avatarButton(page)).toHaveAttribute("aria-expanded", "true");
    // Disclosure region, not role=menu.
    await expect(m).not.toHaveAttribute("role", "menu");
    await expect(m).toHaveAttribute("aria-label", T.menu.de);
    await expect(m.locator('[role="menu"], [role="menuitem"]')).toHaveCount(0);
    await expect(m.getByText(email, { exact: true })).toBeVisible();
    await expectEntryNames(m, "de");
    for (const k of ENTRIES)
      await expect(entry(m, k)).toHaveAttribute("href", TARGET[k]);
    await expect(m.getByText(/^(DE|EN|Deutsch|English)$/)).toHaveCount(0);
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

/** No sideways scroll; the entries lie inside the menu, one below the other, big enough to tap. */
async function expectMenuFits(page: Page, m: Locator, what: string) {
  await noHorizontalScroll(page, what);
  const mb = await box(m);
  let bottom = mb.y;
  for (const c of await m.locator("a[href], button").all()) {
    const b = await box(c);
    expect(b.h, `${what}: entry height`).toBeGreaterThanOrEqual(44);
    expect(b.y, `${what}: no overlap`).toBeGreaterThanOrEqual(bottom - 1);
    expect(b.x, `${what}: left`).toBeGreaterThanOrEqual(mb.x);
    expect(b.x + b.w, `${what}: right`).toBeLessThanOrEqual(mb.x + mb.w);
    expect(
      await c.evaluate((el) => el.scrollWidth > el.clientWidth),
      `${what}: entry cut off`,
    ).toBe(false);
    bottom = b.y + b.h;
  }
  expect(bottom, `${what}: last entry inside`).toBeLessThanOrEqual(mb.y + mb.h);
}

test.describe("#173 layout: sheet below 480, popover from 480", () => {
  test("placement, header still, long email wraps, nothing cut off", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const email = LONG_EMAIL();
    expect(email.length).toBe(75);
    await signedIn(page, "de", email);
    const height = 720;
    for (const width of [320, 360, 480, 1280]) {
      await page.setViewportSize({ width, height });
      await page.goto("/recipes");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const headerBefore = await box(header(page));
      const avatar = await box(avatarButton(page));
      expect(avatar.w, `${width}: avatar width`).toBeGreaterThanOrEqual(44);
      expect(avatar.h, `${width}: avatar height`).toBeGreaterThanOrEqual(44);
      const m = await openMenu(page);
      const mb = await box(m);
      if (width < 480) {
        expect(mb.x, `${width}: sheet left`).toBe(0);
        expect(mb.w, `${width}: sheet full width`).toBe(width);
        expect(mb.y + mb.h, `${width}: sheet at bottom`).toBe(height);
        expect(mb.y, `${width}: header stays free`).toBeGreaterThanOrEqual(
          headerBefore.y + headerBefore.h,
        );
      } else {
        expect(mb.y, `${width}: below the avatar`).toBeGreaterThanOrEqual(
          avatar.y + avatar.h,
        );
        expect(mb.x).toBeGreaterThanOrEqual(0);
        expect(mb.x + mb.w).toBeLessThanOrEqual(width);
        expect(mb.y + mb.h).toBeLessThanOrEqual(height);
      }
      await expectMenuFits(page, m, `${width}`);
      const text = m.getByText(email, { exact: true });
      await expect(text).toBeVisible();
      expect(
        await text.evaluate((el) => ({
          ellipsis: getComputedStyle(el).textOverflow === "ellipsis",
          clipped: el.scrollWidth > el.clientWidth,
        })),
        `${width}: whole email`,
      ).toEqual({ ellipsis: false, clipped: false });
      expect(await box(header(page)), `${width}: header still`).toEqual(
        headerBefore,
      );
      expect(await box(avatarButton(page)), `${width}: avatar still`).toEqual(
        avatar,
      );
      await page.keyboard.press("Escape");
      await expect(m).toBeHidden();
    }
    await page.setViewportSize({ width: 320, height });
    await chooseLanguage(page, "English");
    const m = await openMenu(page, "en");
    await expectEntryNames(m, "en");
    await expectMenuFits(page, m, "320 en");
  });

  test("zoom 200 % (640x360): menu fully reachable, page behind does not scroll", async ({
    page,
  }) => {
    await signedIn(page, "de");
    await page.setViewportSize({ width: 640, height: 360 });
    await page.goto("/account");
    await expect(
      page.getByRole("heading", { name: "Rechtliches" }),
    ).toBeVisible();
    const m = await openMenu(page);
    const scrollY = () => page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 200);
    // Room for a scroll that must not happen.
    await page.waitForTimeout(200);
    expect(await scrollY(), "page behind stays").toBe(0);
    await signOut(m).scrollIntoViewIfNeeded();
    await expect(signOut(m)).toBeInViewport();
    await noHorizontalScroll(page, "640x360");
    // The same wheel movement scrolls once the menu is closed.
    await page.keyboard.press("Escape");
    await expect(m).toBeHidden();
    await page.mouse.wheel(0, 200);
    await expect.poll(scrollY).toBeGreaterThan(0);
  });
});

test.describe("#173 keyboard and focus", () => {
  test("Enter, Space and click open it with focus on 'Konto'; hover does not", async ({
    page,
  }) => {
    await signedIn(page, "de");
    await page.goto("/recipes");
    const button = avatarButton(page);
    const m = await menu(page);
    await button.hover();
    await expect(button).toHaveAttribute("aria-expanded", "false");
    for (const how of ["Enter", " ", "click"] as const) {
      if (how === "click") await button.click();
      else {
        await button.focus();
        await page.keyboard.press(how);
      }
      await expect(m, `'${how}' opens`).toBeVisible();
      await expect(entry(m, "account"), `'${how}'`).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(m).toBeHidden();
    }
  });

  for (const width of [390, 1280]) {
    test(`tab order, visible focus and focus trap / leave at ${width} px`, async ({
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
      await expectFocusRing(order[0]);
      for (const next of order.slice(1)) {
        await page.keyboard.press("Tab");
        await expect(next).toBeFocused();
        await expectFocusRing(next);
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

  test("closes with Escape, a click outside and the avatar, focus back on the avatar", async ({
    page,
  }) => {
    await signedIn(page, "de");
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 720 });
      await page.goto("/recipes");
      const button = avatarButton(page);
      for (const how of ["Escape", "outside", "avatar"] as const) {
        const m = await openMenu(page);
        if (how === "Escape") await page.keyboard.press("Escape");
        else if (how === "outside") await page.mouse.click(5, 200);
        else await button.click();
        await expect(m, `${width} ${how}`).toBeHidden();
        await expect(button).toHaveAttribute("aria-expanded", "false");
        await expect(button, `${width} ${how}`).toBeFocused();
      }
    }
  });

  test("choosing an entry navigates and focuses the page start", async ({
    page,
  }) => {
    await signedIn(page, "de");
    for (const k of ENTRIES) {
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
      expect(focusOk, `${k}: focus like any page change`).toBe(true);
    }
  });

  test("sign out leads to /login with focus on the email field", async ({
    page,
  }) => {
    await signedIn(page, "de");
    await page.goto("/recipes");
    const m = await openMenu(page);
    await signOut(m).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByLabel(T.email.de)).toBeFocused();
  });
});

test.describe("#173 offline", () => {
  test("menu opens and all entries work offline", async ({ page, context }) => {
    await signedIn(page, "de");
    await page.goto("/recipes");
    // The page files must be in the service worker's cache before the connection drops.
    await waitForServiceWorker(page);
    await expect(avatarButton(page)).toBeVisible();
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
    // The login page file must be in the service worker's cache before the connection drops.
    await waitForServiceWorker(page);
    await expect(avatarButton(page)).toBeVisible();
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

  test("sign out online with server error: status on /login", async ({
    page,
  }) => {
    await signedIn(page, "de");
    await page.route("**/api/session", (route) =>
      route.request().method() === "DELETE"
        ? route.fulfill({ status: 500, body: "" })
        : route.continue(),
    );
    await page.goto("/recipes");
    const m = await openMenu(page);
    await signOut(m).click();
    await expect(page).toHaveURL(/\/login$/);
    const status = page.getByRole("status").filter({
      hasText:
        "Abmelden hat nicht geklappt. Du wurdest auf diesem Gerät trotzdem abgemeldet.",
    });
    await expect(status).toHaveCount(1);
    await expect(status).toBeVisible();
  });
});

test.describe("#173 axe", () => {
  async function check(page: Page, what: string) {
    const { violations } = await new AxeBuilder({ page })
      // One call: withTags and withRules would replace each other.
      .options({
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        rules: { "label-content-name-mismatch": { enabled: true } },
      })
      .analyze();
    expect(
      violations.map((v) => v.id),
      what,
    ).toEqual([]);
  }

  for (const width of [360, 1280]) {
    test(`menu closed and open, online and offline at ${width} px`, async ({
      page,
      context,
    }) => {
      await signedIn(page, "de");
      await page.setViewportSize({ width, height: 720 });
      await page.goto("/recipes");
      await check(page, "closed");
      await openMenu(page);
      await check(page, "open");
      await page.keyboard.press("Escape");
      await context.setOffline(true);
      await expect(offlineBadge(page)).toBeVisible();
      await openMenu(page);
      await check(page, "open, offline");
    });
  }
});
