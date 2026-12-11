import { expect, test, type Page } from "@playwright/test";
import { offlineBadge, offlinePopover, register, uniqueEmail } from "./helpers";

// #160: the main navigation keeps its place when the offline badge appears.
// #159: the explanation is a popover at the badge, not part of the header flow.

const EXPLANATION =
  "Offline heißt: keine Verbindung zum Server. Du kannst alles lesen, aber nichts ändern.";
const WIDTHS = [1280, 360];

function mainNav(page: Page) {
  return page.getByRole("navigation", { name: "Hauptnavigation" });
}

async function navBoxes(page: Page) {
  const out: { x: number; width: number }[] = [];
  for (const name of ["Vorrat", "Rezepte"]) {
    const box = await mainNav(page).getByRole("link", { name }).boundingBox();
    out.push({ x: box!.x, width: box!.width });
  }
  return out;
}

async function headerWidths(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector("header")!;
    return {
      header: header.getBoundingClientRect().width,
      headerScroll: header.scrollWidth,
      doc: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    };
  });
}

for (const width of WIDTHS) {
  test.describe(`header at ${width} px`, () => {
    test.use({ viewport: { width, height: 740 } });

    test("the navigation stays in place when the offline badge appears (#160)", async ({
      page,
      context,
    }) => {
      await register(page, uniqueEmail());
      await expect(mainNav(page)).toBeVisible();
      const online = await navBoxes(page);

      await context.setOffline(true);
      await expect(offlineBadge(page)).toBeVisible();
      const offline = await navBoxes(page);

      expect(offline).toEqual(online);
    });

    test("the explanation does not widen the header and stays in the window (#159)", async ({
      page,
      context,
    }) => {
      await register(page, uniqueEmail());
      await context.setOffline(true);
      const badge = offlineBadge(page);
      await expect(badge).toBeVisible();
      const closed = await headerWidths(page);
      const navClosed = await navBoxes(page);
      const headerHeight = (await page.getByRole("banner").boundingBox())!
        .height;

      await badge.click();
      const text = offlinePopover(page).getByText(EXPLANATION);
      await expect(text).toBeVisible();

      const open = await headerWidths(page);
      expect(open.header).toBe(closed.header);
      expect(open.headerScroll).toBeLessThanOrEqual(open.header);
      expect(open.doc).toBeLessThanOrEqual(open.client);
      expect(await navBoxes(page)).toEqual(navClosed);
      // Overlay: the header does not grow and the content below does not move.
      expect((await page.getByRole("banner").boundingBox())!.height).toBe(
        headerHeight,
      );

      const box = (await text.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      const positioned = await text.evaluate((el) => {
        for (let n: Element | null = el; n; n = n.parentElement) {
          const p = getComputedStyle(n).position;
          if (p === "absolute" || p === "fixed") return true;
        }
        return false;
      });
      expect(positioned).toBe(true);
    });
  });
}

test.describe("popover behaviour on a desktop window", () => {
  test.use({ viewport: { width: 1280, height: 740 } });

  test("hover opens it, leaving closes it", async ({ page, context }) => {
    await register(page, uniqueEmail());
    await context.setOffline(true);
    const badge = offlineBadge(page);
    await expect(badge).toBeVisible();
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeHidden();

    await badge.hover();
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeVisible();

    await page.mouse.move(5, 400);
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeHidden();
  });

  test("a still mouse does not reopen it when the connection drops again (#166)", async ({
    page,
    context,
  }) => {
    await register(page, uniqueEmail());
    await context.setOffline(true);
    const badge = offlineBadge(page);
    await expect(badge).toBeVisible();

    // The pointer rests on the badge and opens the popover by hovering.
    const box = (await badge.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeVisible();

    // The connection returns: the badge disappears; the mouse does not move.
    await context.setOffline(false);
    await expect(badge).toBeHidden();

    // The connection drops again: the badge reappears under the still pointer.
    await context.setOffline(true);
    await expect(badge).toBeVisible();
    // Give a wrongly opening popover time to show up before checking it stays closed.
    await page.waitForTimeout(500);
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeHidden();

    // A new movement over the badge opens it as usual.
    await page.mouse.move(x + 1, y);
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeVisible();
  });

  test("click and Enter toggle it, Escape closes it, the badge stays visible", async ({
    page,
    context,
  }) => {
    await register(page, uniqueEmail());
    await context.setOffline(true);
    const badge = offlineBadge(page);
    await expect(badge).toBeVisible();

    await page.mouse.move(5, 400);
    await badge.click();
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeVisible();
    await page.mouse.move(5, 400);
    // Opened by click: stays after the pointer leaves.
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeVisible();
    await badge.click();
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeHidden();

    await badge.focus();
    await page.keyboard.press("Enter");
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeVisible();
    await expect(badge).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeHidden();
    await expect(badge).toBeVisible();
  });

  test("screen readers reach the content through the badge", async ({
    page,
    context,
  }) => {
    await register(page, uniqueEmail());
    await context.setOffline(true);
    const badge = offlineBadge(page);
    await expect(badge).toBeVisible();

    await badge.focus();
    await page.keyboard.press("Enter");
    await expect(badge).toHaveAttribute("aria-expanded", "true");
    const id = await badge.getAttribute("aria-controls");
    const describedBy = await badge.getAttribute("aria-describedby");
    const target = id ?? describedBy;
    expect(target).toBeTruthy();
    await expect(page.locator(`[id="${target}"]`)).toContainText(EXPLANATION);
    await expect(page.locator(`[id="${target}"]`)).toContainText(
      "Offline – nur lesen",
    );
  });
});

// Signed-out pages: the centred logo keeps its place when the offline badge appears.
for (const width of [1900, 1280]) {
  for (const path of ["/login", "/register"]) {
    test(`logo stays in place on ${path} at ${width} px when offline`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(path);
      const logo = page.getByRole("banner").getByRole("link").first();
      await expect(logo).toBeVisible();
      const online = (await logo.boundingBox())!;

      await context.setOffline(true);
      const badge = offlineBadge(page);
      await expect(badge).toBeVisible();
      const offline = (await logo.boundingBox())!;

      expect(offline.x).toBeCloseTo(online.x, 0);
      expect(offline.y).toBeCloseTo(online.y, 0);
      const mark = (await badge.boundingBox())!;
      expect(mark.x).toBeGreaterThanOrEqual(0);
      expect(mark.x + mark.width).toBeLessThanOrEqual(width);
    });
  }
}

// Signed-out pages, remaining cases: header height, logo position and content position
// stay the same when the offline badge appears; the badge lies fully in the viewport.
type Probe = {
  logo: { x: number; y: number };
  header: number;
  heading: number;
};

async function probe(page: Page): Promise<Probe> {
  const logo = (await page
    .getByRole("banner")
    .getByRole("link")
    .first()
    .boundingBox())!;
  const header = (await page.getByRole("banner").boundingBox())!.height;
  const heading = (await page.getByRole("heading", { level: 1 }).boundingBox())!
    .y;
  return { logo: { x: logo.x, y: logo.y }, header, heading };
}

async function expectBadgeInViewport(page: Page, width: number) {
  const mark = (await offlineBadge(page).boundingBox())!;
  expect(mark.x).toBeGreaterThanOrEqual(0);
  expect(mark.x + mark.width).toBeLessThanOrEqual(width);
}

const LEGAL = ["/privacy", "/imprint"];
const AUTH = ["/login", "/register"];
const CASES: [string, number[]][] = [
  ...LEGAL.map((p): [string, number[]] => [p, [1900, 1280, 1024, 390, 360]]),
  ...AUTH.map((p): [string, number[]] => [p, [390, 768, 360]]),
];

for (const [path, widths] of CASES) {
  for (const width of widths) {
    test(`header, logo and content stay in place on ${path} at ${width} px when offline`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const online = await probe(page);

      await context.setOffline(true);
      await expect(offlineBadge(page)).toBeVisible();
      const offline = await probe(page);

      expect(offline.logo.x).toBeCloseTo(online.logo.x, 0);
      expect(offline.logo.y).toBeCloseTo(online.logo.y, 0);
      expect(offline.header).toBeCloseTo(online.header, 0);
      expect(offline.heading).toBeCloseTo(online.heading, 0);
      await expectBadgeInViewport(page, width);
    });
  }
}

// Legal pages below 1024 px: the "Anmelden" link and the logo keep x and y offline.
for (const path of LEGAL) {
  test(`login link and logo stay in place on ${path} below 1024 px when offline`, async ({
    page,
    context,
  }) => {
    const moved: string[] = [];
    for (const width of [1023, 768, 480, 360, 320]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const link = page
        .getByRole("banner")
        .getByRole("link", { name: "Anmelden" });
      const logo = page.getByRole("banner").getByRole("link").first();
      const online = {
        link: (await link.boundingBox())!,
        logo: (await logo.boundingBox())!,
      };

      await context.setOffline(true);
      await expect(offlineBadge(page)).toBeVisible();
      const offline = {
        link: (await link.boundingBox())!,
        logo: (await logo.boundingBox())!,
      };
      await context.setOffline(false);

      const fmt = (b: { x: number; y: number }) => `${b.x},${b.y}`;
      if (fmt(online.link) !== fmt(offline.link))
        moved.push(
          `${width}px link ${fmt(online.link)} -> ${fmt(offline.link)}`,
        );
      if (fmt(online.logo) !== fmt(offline.logo))
        moved.push(
          `${width}px logo ${fmt(online.logo)} -> ${fmt(offline.logo)}`,
        );
    }
    expect(moved).toEqual([]);
  });
}

// Login and registration: the text mark never overlaps the centred logo.
for (const path of AUTH) {
  test(`offline mark does not overlap the logo on ${path} at any sampled width`, async ({
    page,
    context,
  }) => {
    const overlaps: string[] = [];
    for (const width of [
      340, 360, 390, 479, 480, 520, 560, 600, 640, 768, 1280,
    ]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await context.setOffline(true);
      const badge = offlineBadge(page);
      await expect(badge).toBeVisible();
      const mark = (await badge.boundingBox())!;
      const logo = (await page
        .getByRole("banner")
        .getByRole("link")
        .first()
        .boundingBox())!;
      await context.setOffline(false);

      const x =
        Math.min(mark.x + mark.width, logo.x + logo.width) -
        Math.max(mark.x, logo.x);
      const y =
        Math.min(mark.y + mark.height, logo.y + logo.height) -
        Math.max(mark.y, logo.y);
      if (x > 0 && y > 0)
        overlaps.push(
          `${width}px mark x=${mark.x.toFixed(0)}..${(mark.x + mark.width).toFixed(0)} logo x=${logo.x.toFixed(0)}..${(logo.x + logo.width).toFixed(0)}`,
        );
    }
    expect(overlaps).toEqual([]);
  });
}
