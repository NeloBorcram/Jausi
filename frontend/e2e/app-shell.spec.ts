import { expect, test, type Page } from "@playwright/test";
import {
  accountMenuButton,
  languageButton,
  languageMenu,
  offlineBadge,
  offlinePopover,
  register,
  uniqueEmail,
  xsrf,
} from "./helpers";

// Permanently pinned app shell: the header is always sticky at the top, the signed-out
// footer is sticky at the bottom, and nothing focused or opened hides behind them.

const PHONE = { width: 360, height: 740 };
const DESKTOP = { width: 1280, height: 800 };
const TOLERANCE = 0.5;
const MIN_TARGET_PX = 44;

/** Puts many catalog ingredients into the pantry through the API, so the page scrolls. */
async function fillPantry(page: Page, count = 40): Promise<void> {
  const ids = new Set<number>();
  for (const search of ["a", "e", "i", "o", "u", "r", "n", "s"]) {
    const response = await page.request.get(
      `/api/ingredients?search=${encodeURIComponent(search)}`,
    );
    expect(response.ok()).toBe(true);
    for (const item of (await response.json()) as { id: number }[]) {
      ids.add(item.id);
    }
    if (ids.size >= count) break;
  }
  expect(ids.size, "catalog ingredients found").toBeGreaterThanOrEqual(count);
  for (const id of [...ids].slice(0, count)) {
    const put = await page.request.put(`/api/pantry/${id}`, {
      headers: await xsrf(page),
    });
    expect(put.ok(), `PUT /pantry/${id}`).toBe(true);
  }
}

/** Registers, fills the pantry and opens it. */
async function signedInWithLongPantry(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  await fillPantry(page);
  await page.goto("/pantry");
  await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
  await expect(page.locator(".pantry-row").first()).toBeVisible();
}

/** Waits until scrolling and layout have settled (two animation frames). */
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

async function scrollTo(page: Page, y: number): Promise<number> {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await settle(page);
  const scrollY = await page.evaluate(() => window.scrollY);
  expect(scrollY, "page must be scrollable").toBeGreaterThan(0);
  return scrollY;
}

/** Resolves a CSS length token to pixels with a probe element. */
async function tokenPx(page: Page, token: string): Promise<number> {
  return page.evaluate((name) => {
    const probe = document.createElement("div");
    probe.style.cssText = `position:absolute;visibility:hidden;width:1px;height:var(${name})`;
    document.body.appendChild(probe);
    const height = probe.getBoundingClientRect().height;
    probe.remove();
    return height;
  }, token);
}

test("header stays pinned and keeps its token height", async ({
  page,
  context,
}) => {
  async function expectPinned(label: string): Promise<void> {
    await scrollTo(page, 400);
    const header = page.locator("header.app-header");
    const box = (await header.boundingBox())!;
    const expectedHeight = await tokenPx(page, "--header-height");
    expect(
      await header.evaluate((el) => getComputedStyle(el).position),
      `${label}: position`,
    ).toBe("sticky");
    expect(Math.abs(box.y), `${label}: header top`).toBeLessThanOrEqual(
      TOLERANCE,
    );
    expect(
      expectedHeight,
      `${label}: --header-height resolved`,
    ).toBeGreaterThan(0);
    expect(
      Math.abs(box.height - expectedHeight),
      `${label}: header height ${box.height} vs token ${expectedHeight}`,
    ).toBeLessThanOrEqual(TOLERANCE);
  }

  // Signed out first, so the session cookie does not exist yet.
  for (const viewport of [PHONE, DESKTOP]) {
    await page.setViewportSize(viewport);
    await page.goto("/privacy");
    await expect(page.locator("header.app-header")).toBeVisible();
    await expectPinned(`signed out, ${viewport.width}`);
  }

  await register(page, uniqueEmail());
  await fillPantry(page);
  for (const viewport of [PHONE, DESKTOP]) {
    await page.setViewportSize(viewport);
    await page.goto("/pantry");
    await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
    // The hero shows before the list: wait for the rows, or the page is too short to scroll.
    await expect(page.locator(".pantry-row").first()).toBeVisible();
    await expectPinned(`pantry, ${viewport.width}`);

    await page.goto("/recipes/new");
    await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
    await expectPinned(`recipe form with back button, ${viewport.width}`);

    await page.goto("/pantry");
    await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
    await expect(page.locator(".pantry-row").first()).toBeVisible();
    await context.setOffline(true);
    await expect(offlineBadge(page)).toBeVisible();
    await expectPinned(`offline, ${viewport.width}`);
    await context.setOffline(false);
  }
});

test("signed-out footer stays pinned at the bottom", async ({ page }) => {
  for (const viewport of [
    { width: 360, height: 740 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    for (const path of ["/privacy", "/login"]) {
      const label = `${path} at ${viewport.width}`;
      await page.goto(path);
      const footer = page.locator("footer.app-footer");
      await expect(footer).toBeVisible();
      if (path === "/privacy") await scrollTo(page, 300);
      else await settle(page);

      expect(
        await footer.evaluate((el) => getComputedStyle(el).position),
        `${label}: footer position`,
      ).toBe("sticky");
      const box = (await footer.boundingBox())!;
      expect(
        Math.abs(box.y + box.height - viewport.height),
        `${label}: footer bottom ${box.y + box.height} vs ${viewport.height}`,
      ).toBeLessThanOrEqual(TOLERANCE);

      for (const name of ["Datenschutz", "Impressum"]) {
        const link = footer.getByRole("link", { name, exact: true });
        await expect(link, `${label}: ${name}`).toBeVisible();
        const linkBox = (await link.boundingBox())!;
        expect(
          linkBox.height,
          `${label}: ${name} height`,
        ).toBeGreaterThanOrEqual(MIN_TARGET_PX);
        const onTop = await link.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(
            r.x + r.width / 2,
            r.y + r.height / 2,
          );
          return !!hit && (hit === el || el.contains(hit));
        });
        expect(onTop, `${label}: ${name} is topmost`).toBe(true);
      }
    }
  }
});

type FocusBounds = { top: number; bottom: number };

/** Checks that the focused element lies between the header and the bottom bar or footer. */
async function focusedBounds(page: Page): Promise<
  | { skipped: true }
  | {
      skipped: false;
      description: string;
      rect: FocusBounds;
      bounds: FocusBounds;
    }
> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) {
      return { skipped: true as const };
    }
    const bars = [".app-header", ".main-nav--bar", "footer.app-footer"]
      .map((selector) => document.querySelector(selector))
      .filter((bar): bar is Element => bar !== null);
    if (bars.some((bar) => bar.contains(el))) return { skipped: true as const };
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return { skipped: true as const };
    const header = document
      .querySelector(".app-header")!
      .getBoundingClientRect();
    const lower = [".main-nav--bar", "footer.app-footer"]
      .map((selector) => document.querySelector(selector))
      .filter((bar): bar is Element => bar !== null)
      .map((bar) => bar.getBoundingClientRect().top);
    return {
      skipped: false as const,
      description: `${el.tagName.toLowerCase()}[${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 20) ?? ""}]`,
      rect: { top: rect.top, bottom: rect.bottom },
      bounds: {
        top: header.bottom,
        bottom: Math.min(window.innerHeight, ...lower),
      },
    };
  });
}

async function tabThrough(page: Page, label: string): Promise<void> {
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press(key);
      await settle(page);
      const result = await focusedBounds(page);
      if (result.skipped) continue;
      const where = `${label}, ${key} #${i + 1}, ${result.description}`;
      // WCAG 2.4.11: not hidden behind the bars. A control taller than a touch target (a
      // textarea) may reach under a bar; the browser does not scroll a partly visible one.
      // So at least one touch target of it, or all of it if it is smaller, must be visible.
      const height = result.rect.bottom - result.rect.top;
      const visible =
        Math.min(result.rect.bottom, result.bounds.bottom) -
        Math.max(result.rect.top, result.bounds.top);
      expect(
        visible,
        `${where}: hidden behind header, bar or footer`,
      ).toBeGreaterThanOrEqual(Math.min(height, 44) - TOLERANCE);
    }
  }
}

test("focused controls are never hidden behind the pinned bars", async ({
  page,
}) => {
  // The narrow phone: the bars take the same height at 360 px, so it is the stricter case.
  await page.setViewportSize({ width: 320, height: 640 });

  // Signed out on /register with the footer.
  await page.goto("/register");
  await expect(page.locator("footer.app-footer")).toBeVisible();
  await tabThrough(page, "register");

  // Signed in on /recipes/new with the bottom navigation.
  await register(page, uniqueEmail());
  await page.goto("/recipes/new");
  await expect(page.locator(".main-nav--bar")).toBeVisible();
  await tabThrough(page, "recipe form");
});

test("popovers and menus sit above the content and the account menu closes on outside click", async ({
  page,
  context,
}) => {
  async function expectOnTop(
    panel: ReturnType<Page["locator"]>,
    label: string,
  ): Promise<void> {
    await expect(panel, `${label} visible`).toBeVisible();
    const onTop = await panel.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(
        r.x + r.width / 2,
        r.y + r.height / 2,
      );
      return !!hit && (hit === el || el.contains(hit));
    });
    expect(onTop, `${label} is topmost at its centre`).toBe(true);
  }

  await signedInWithLongPantry(page);
  for (const viewport of [{ width: 360, height: 740 }, DESKTOP]) {
    const label = `${viewport.width}`;
    await context.setOffline(false);
    await page.setViewportSize(viewport);

    // Account menu.
    await page.goto("/pantry");
    await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
    await expect(page.locator(".pantry-row").first()).toBeVisible();
    await scrollTo(page, 400);
    await accountMenuButton(page).click();
    const panel = page.locator(".account-menu-panel");
    await expectOnTop(panel, `account menu at ${label}`);

    // Click the content area away from the panel and the header.
    const point = await page.evaluate(() => {
      const main = document.querySelector("main")!.getBoundingClientRect();
      const header = document
        .querySelector(".app-header")!
        .getBoundingClientRect();
      const y = Math.max(main.top, header.bottom) + 20;
      return { x: 5, y };
    });
    const panelBox = (await panel.boundingBox())!;
    expect(
      point.x >= panelBox.x &&
        point.x <= panelBox.x + panelBox.width &&
        point.y >= panelBox.y &&
        point.y <= panelBox.y + panelBox.height,
      "outside click point lies outside the panel",
    ).toBe(false);
    await page.mouse.click(point.x, point.y);
    await expect(panel, `account menu at ${label} closes`).toBeHidden();

    // Language list.
    await page.goto("/pantry");
    await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
    await expect(page.locator(".pantry-row").first()).toBeVisible();
    await scrollTo(page, 400);
    await languageButton(page).click();
    await expectOnTop(await languageMenu(page), `language list at ${label}`);

    // Offline popover.
    await page.goto("/pantry");
    await expect(page.getByRole("heading", { name: "Vorrat" })).toBeVisible();
    await expect(page.locator(".pantry-row").first()).toBeVisible();
    await scrollTo(page, 400);
    await context.setOffline(true);
    await offlineBadge(page).click();
    await expectOnTop(offlinePopover(page), `offline popover at ${label}`);
  }
});
