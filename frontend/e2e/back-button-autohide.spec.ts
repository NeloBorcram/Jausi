import { expect, test, type Locator, type Page } from "@playwright/test";
import { headerBack, register, uniqueEmail } from "./helpers";

// The floating back button hides while scrolling down so it does not sit on card edges and
// field borders (decision 21.12., variant b): visible at the page start (scrollY < 72),
// while scrolling up, on keyboard focus and on pages that do not scroll. Hidden = opacity 0,
// translateX(-8px), pointer-events none; it stays in the accessibility tree and Tab order.

const WIDTHS = [360, 320, 1280] as const;
const MISSING = "/recipes/987654321"; // short page: not found card, back button, no scroll

/** Makes the page reliably long, independent of the text length. */
async function makeLong(page: Page) {
  await page.evaluate(() => {
    document.body.style.minHeight = "4000px";
  });
}

async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      ),
  );
  await page.waitForTimeout(350); // longer than the 150 ms transition
}

async function scrollY(page: Page): Promise<number> {
  return page.evaluate(() => window.scrollY);
}

async function wheel(page: Page, dy: number) {
  const from = await scrollY(page);
  await page.mouse.move(200, 400);
  await page.mouse.wheel(0, dy);
  await expect.poll(() => scrollY(page)).not.toBe(from);
  await settle(page);
}

async function scrollTo(page: Page, y: number) {
  await page.evaluate((v) => window.scrollTo(0, v), y);
  await settle(page);
}

const opacity = (back: Locator) =>
  back.evaluate((el) => parseFloat(getComputedStyle(el).opacity));

async function expectShown(back: Locator, what: string) {
  await expect.poll(() => opacity(back), { message: what }).toBe(1);
  expect(
    await back.evaluate((el) => getComputedStyle(el).pointerEvents),
    `${what}: pointer-events`,
  ).not.toBe("none");
}

async function expectHidden(back: Locator, what: string) {
  await expect.poll(() => opacity(back), { message: what }).toBe(0);
  expect(
    await back.evaluate((el) => getComputedStyle(el).pointerEvents),
    `${what}: pointer-events`,
  ).toBe("none");
}

/** Hidden, but still there for assistive technology and the keyboard. */
async function expectInA11yTree(page: Page, back: Locator, what: string) {
  const s = await back.evaluate((el) => {
    const c = getComputedStyle(el);
    return {
      display: c.display,
      visibility: c.visibility,
      ariaHidden: el.closest("[aria-hidden='true']") !== null,
      inert: el.closest("[inert]") !== null,
      transform: c.transform,
    };
  });
  expect(s.display, `${what}: display`).not.toBe("none");
  expect(s.visibility, `${what}: visibility`).toBe("visible");
  expect(s.ariaHidden, `${what}: no aria-hidden`).toBe(false);
  expect(s.inert, `${what}: not inert`).toBe(false);
  expect(s.transform, `${what}: moved left`).not.toBe("none");
  expect(await back.getAttribute("aria-hidden"), what).toBeNull();
  // Found by role and name, as before.
  await expect(headerBack(page, "Konto"), what).toHaveCount(1);
}

async function openLong(page: Page, width: number, height = 640) {
  await page.setViewportSize({ width, height });
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await makeLong(page);
  const back = headerBack(page, "Konto");
  await expect(back).toBeVisible();
  return back;
}

test.beforeEach(async ({ page }) => {
  await register(page, uniqueEmail());
});

for (const width of WIDTHS) {
  test.describe(`at ${width} px`, () => {
    test("visible at the start; hidden when scrolling down; stays in the a11y tree", async ({
      page,
    }) => {
      const back = await openLong(page, width);
      await expectShown(back, "start");
      await wheel(page, 400);
      expect(await scrollY(page)).toBeGreaterThan(72);
      await expectHidden(back, "after scrolling down");
      await expectInA11yTree(page, back, "hidden");
    });

    test("scrolling up shows it again; back at the top (scrollY < 72) it is shown", async ({
      page,
    }) => {
      const back = await openLong(page, width);
      await wheel(page, 800);
      await expectHidden(back, "down");
      await wheel(page, -150);
      expect(await scrollY(page)).toBeGreaterThan(72);
      await expectShown(back, "scrolling up, far from the top");
      await wheel(page, 400);
      await expectHidden(back, "down again");
      await scrollTo(page, 40);
      expect(await scrollY(page)).toBeLessThan(72);
      await expectShown(back, "scrollY < 72");
    });

    test("threshold: a downward move of 8 px or less does not hide, more does", async ({
      page,
    }) => {
      const back = await openLong(page, width);
      await scrollTo(page, 300);
      await wheel(page, -40); // direction is up, button shown
      await expectShown(back, "after a small scroll up");
      await page.evaluate(() => window.scrollBy(0, 6));
      await settle(page);
      await expectShown(back, "6 px down");
      await page.evaluate(() => window.scrollBy(0, 40));
      await settle(page);
      await expectHidden(back, "40 px down");
    });

    test("scrollY below 72 never hides, even when scrolling down", async ({
      page,
    }) => {
      const back = await openLong(page, width);
      await scrollTo(page, 60);
      await expectShown(back, "scrollY 60");
      await page.evaluate(() => window.scrollBy(0, 10)); // 70, still < 72
      await settle(page);
      await expectShown(back, "scrollY 70");
    });

    test("keyboard focus shows it at once; Tab reaches it while hidden", async ({
      page,
    }) => {
      const back = await openLong(page, width);
      await wheel(page, 500);
      await expectHidden(back, "hidden before Tab");
      await page.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      let focused = false;
      for (let i = 0; i < 20 && !focused; i++) {
        await page.keyboard.press("Tab");
        focused = await back.evaluate((el) => el === document.activeElement);
      }
      expect(focused, "Tab reaches the hidden button").toBe(true);
      expect(await back.evaluate((el) => el.matches(":focus-visible"))).toBe(
        true,
      );
      // 150 ms transition at most; "at once" means no waiting for a scroll.
      await expect.poll(() => opacity(back), { timeout: 600 }).toBe(1);
      await expectShown(back, "focused");
      // Leaving the button (Tab on) hides it again while scrolled down.
      await page.keyboard.press("Tab");
      await expect(back).not.toBeFocused();
      await expectHidden(back, "focus left, still scrolled down");
    });

    test("short page without scrolling: always visible", async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(MISSING);
      const back = page.getByRole("link", { name: /^Zurück zu / });
      await expect(back).toBeVisible();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollHeight <=
            document.documentElement.clientHeight,
        ),
        "page does not scroll",
      ).toBe(true);
      await page.mouse.move(200, 400);
      await page.mouse.wheel(0, 300);
      await settle(page);
      await expectShown(back, "short page after wheel");
    });

    test("size and position unchanged", async ({ page }) => {
      const back = await openLong(page, width);
      const check = async (what: string) => {
        const b = (await back.boundingBox())!;
        expect(b.width, `${what}: width`).toBeCloseTo(44, 0);
        expect(b.height, `${what}: height`).toBeCloseTo(44, 0);
        expect(b.y, `${what}: top`).toBeCloseTo(72, 0);
        if (width < 960) expect(b.x, `${what}: left`).toBeCloseTo(12, 0);
        else expect(b.x, `${what}: left`).toBeCloseTo(width / 2 - 496, 0);
      };
      await check("start");
      await wheel(page, 600);
      await expectHidden(back, "down");
      // The hidden button sits 8 px further left; its layout box stays put.
      const layout = await back.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const c = getComputedStyle(el);
        return { left: c.left, top: c.top, w: r.width, h: r.height };
      });
      expect(parseFloat(layout.top)).toBeCloseTo(72, 0);
      expect(layout.w).toBeCloseTo(44, 0);
      expect(layout.h).toBeCloseTo(44, 0);
      const tf = await back.evaluate((el) => getComputedStyle(el).transform);
      expect(tf, "translateX(-8px)").toBe("matrix(1, 0, 0, 1, -8, 0)");
      await wheel(page, -200);
      await check("shown again");
    });

    test("a mouse click on the area under the hidden button hits what lies below", async ({
      page,
    }) => {
      const back = await openLong(page, width);
      await wheel(page, 500);
      await expectHidden(back, "hidden");
      const b = (await back.boundingBox())!;
      const x = b.x + b.width / 2 + 8; // layout position, the button is 8 px to the left
      const y = b.y + b.height / 2;
      const url = page.url();
      const hit = await page.evaluate(
        ([px, py]) => {
          const el = document.elementFromPoint(px, py);
          return {
            isButton: !!el?.closest(".back-button"),
            tag: el?.tagName ?? null,
          };
        },
        [x, y] as [number, number],
      );
      expect(hit.isButton, "elementFromPoint skips the hidden button").toBe(
        false,
      );
      expect(hit.tag).not.toBeNull();
      await page.evaluate(() => {
        (window as unknown as { __hits: string[] }).__hits = [];
        document.addEventListener(
          "click",
          (e) =>
            (window as unknown as { __hits: string[] }).__hits.push(
              (e.target as HTMLElement).closest(".back-button")
                ? "button"
                : "other",
            ),
          true,
        );
      });
      await page.mouse.click(x, y);
      expect(
        await page.evaluate(
          () => (window as unknown as { __hits: string[] }).__hits,
        ),
      ).toEqual(["other"]);
      expect(page.url(), "no navigation").toBe(url);
    });
  });
}

test.describe("motion", () => {
  test("transition 150 ms ease-out", async ({ page }) => {
    const back = await openLong(page, 360);
    const t = await back.evaluate((el) => {
      const c = getComputedStyle(el);
      return {
        duration: c.transitionDuration,
        property: c.transitionProperty,
        timing: c.transitionTimingFunction,
      };
    });
    expect(t.duration.split(",").map((s) => s.trim())).toContain("0.15s");
    expect(t.duration).not.toContain("0s, 0s");
    expect(t.property).toMatch(/opacity|all/);
    expect(t.property).toMatch(/transform|all/);
    expect(t.timing).toContain("ease-out");
  });

  test("prefers-reduced-motion: no transition, switches at once", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const back = await openLong(page, 360);
    const durations = await back.evaluate((el) =>
      getComputedStyle(el)
        .transitionDuration.split(",")
        .map((s) => s.trim()),
    );
    expect(durations.every((d) => d === "0s")).toBe(true);
    await page.mouse.move(200, 400);
    await page.mouse.wheel(0, 500);
    await expect.poll(() => scrollY(page)).toBeGreaterThan(72);
    // No settle wait: with reduced motion the next frames already show the end state.
    await page.evaluate(
      () =>
        new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
    await page.waitForTimeout(50);
    expect(await opacity(back)).toBe(0);
  });
});

test("negative scrollY (rubber band) is ignored", async ({ page }) => {
  const back = await openLong(page, 360);
  await scrollTo(page, 300);
  await wheel(page, -40);
  await expectShown(back, "shown while scrolling up");
  // Simulate an overscroll sample: scroll events with scrollY below 0 must not hide it.
  await page.evaluate(() => {
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      get: () => -30,
    });
    window.dispatchEvent(new Event("scroll"));
  });
  await settle(page);
  await expectShown(back, "scrollY -30");
});
