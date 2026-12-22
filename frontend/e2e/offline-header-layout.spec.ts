import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  offlineBadge,
  offlinePopover,
  register,
  uniqueEmail,
  mainNav,
} from "./helpers";

// #160: the main navigation keeps its place when the offline badge appears.
// #159: the explanation is a popover at the badge, not part of the header flow.
// #165: the header keeps its height offline and nothing in it overlaps.
// #192: the badge reads "Offline" at every width.
// Widths around the breakpoints of the header in src/style.css.

const EXPLANATION =
  "Offline heißt: keine Verbindung zum Server. Du kannst alles lesen, aber nichts ändern.";

type Box = { x: number; y: number; width: number; height: number };

function overlap(a: Box, b: Box): boolean {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5
  );
}

async function headerHeight(page: Page): Promise<number> {
  return (await page.getByRole("banner").boundingBox())!.height;
}

/** Loads the page with a connection at the given width. */
async function openOnline(
  page: Page,
  context: BrowserContext,
  path: string,
  width: number,
): Promise<void> {
  await context.setOffline(false);
  await page.setViewportSize({ width, height: 740 });
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** The badge shows its word and icon in full, is a large enough target and in the window. */
async function expectWholeBadge(page: Page, width: number, what: string) {
  const badge = offlineBadge(page);
  await expect(badge, what).toHaveText("Offline");
  await expect(
    badge.getByText("Offline", { exact: true }),
    what,
  ).toBeInViewport({ ratio: 1 });
  await expect(badge.locator("svg"), what).toBeInViewport({ ratio: 1 });
  const b = (await badge.boundingBox())!;
  expect(b.width, `${what}: badge width`).toBeGreaterThanOrEqual(44);
  expect(b.height, `${what}: badge height`).toBeGreaterThanOrEqual(44);
  expect(b.x, `${what}: badge left`).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width, `${what}: badge right`).toBeLessThanOrEqual(width);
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

test("signed in: navigation and header stay in place when the badge appears, nothing overlaps (#160, #165)", async ({
  page,
  context,
}) => {
  await register(page, uniqueEmail());
  for (const width of [320, 360, 390, 479, 480, 1280]) {
    const what = `${width}px`;
    await openOnline(page, context, "/pantry", width);
    await expect(mainNav(page)).toBeVisible();
    const online = {
      nav: await navBoxes(page),
      height: await headerHeight(page),
    };

    await context.setOffline(true);
    await expect(offlineBadge(page)).toBeVisible();
    expect(await navBoxes(page), `${what}: navigation`).toEqual(online.nav);
    expect(await headerHeight(page), `${what}: header height`).toBeCloseTo(
      online.height,
      0,
    );
    await expectWholeBadge(page, width, what);

    const badge = offlineBadge(page);
    const b = (await badge.boundingBox())!;
    const others: Box[] = await badge.evaluate((el) =>
      [...document.querySelectorAll("header a, header button")]
        .filter((n) => !n.contains(el) && !el.contains(n))
        .map((n) => n.getBoundingClientRect().toJSON()),
    );
    expect(
      others.filter((box) => overlap(b, box)),
      `${what}: covered by the badge`,
    ).toEqual([]);
  }
});

test("the explanation does not widen or move the header and stays in the window (#159)", async ({
  page,
  context,
}) => {
  await register(page, uniqueEmail());
  for (const width of [320, 360, 1280]) {
    const what = `${width}px`;
    await openOnline(page, context, "/pantry", width);
    await context.setOffline(true);
    await expect(offlineBadge(page)).toBeVisible();
    const closed = {
      widths: await headerWidths(page),
      nav: await navBoxes(page),
      height: await headerHeight(page),
      heading: (await page.getByRole("heading", { level: 1 }).boundingBox())!.y,
    };

    await offlineBadge(page).click();
    const text = offlinePopover(page).getByText(EXPLANATION);
    await expect(text).toBeVisible();

    const open = await headerWidths(page);
    expect(open.header, what).toBe(closed.widths.header);
    expect(open.headerScroll, what).toBeLessThanOrEqual(open.header);
    expect(open.doc, what).toBeLessThanOrEqual(open.client);
    expect(await navBoxes(page), what).toEqual(closed.nav);
    // Overlay: the header does not grow and the content below does not move.
    expect(await headerHeight(page), what).toBe(closed.height);
    expect(
      (await page.getByRole("heading", { level: 1 }).boundingBox())!.y,
      what,
    ).toBe(closed.heading);

    const box = (await text.boundingBox())!;
    expect(box.x, what).toBeGreaterThanOrEqual(0);
    expect(box.y, what).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, what).toBeLessThanOrEqual(width);
  }
});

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

  test("click and Enter toggle it, Escape closes it, the badge stays visible and names it", async ({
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
    // Screen readers reach the content through the badge.
    await expect(badge).toHaveAttribute("aria-expanded", "true");
    const id = await badge.getAttribute("aria-controls");
    expect(id).toBeTruthy();
    await expect(page.locator(`[id="${id}"]`)).toContainText(EXPLANATION);
    await expect(page.locator(`[id="${id}"]`)).toContainText(
      "Offline – nur lesen",
    );
    await page.keyboard.press("Escape");
    await expect(offlinePopover(page).getByText(EXPLANATION)).toBeHidden();
    await expect(badge).toBeVisible();
  });
});

// Signed out: logo, login link, header height and content stay in place when the badge appears.
// /login and /register share one header (centred logo), /privacy and /imprint the other one.
for (const [name, link, cases] of [
  [
    "login and registration",
    false,
    [
      ["/login", [320, 360, 479, 480, 600, 768, 1023, 1024, 1280]],
      ["/register", [320, 1280]],
    ],
  ],
  [
    "legal pages",
    true,
    [
      ["/privacy", [320, 360, 480, 768, 1023, 1024, 1280]],
      ["/imprint", [320, 1280]],
    ],
  ],
] as const) {
  test(`signed out, ${name}: header and content stay in place when the badge appears, nothing overlaps`, async ({
    page,
    context,
  }) => {
    const banner = page.getByRole("banner");
    const place = async () => {
      const logo = (await banner.getByRole("link").first().boundingBox())!;
      const login = link
        ? (await banner.getByRole("link", { name: "Anmelden" }).boundingBox())!
        : null;
      return {
        logo,
        login,
        header: await headerHeight(page),
        heading: (await page.getByRole("heading", { level: 1 }).boundingBox())!
          .y,
      };
    };
    for (const [path, widths] of cases) {
      for (const width of widths) {
        const what = `${path} at ${width}px`;
        await openOnline(page, context, path, width);
        // The link appears once the session is known.
        if (link)
          await expect(
            banner.getByRole("link", { name: "Anmelden" }),
          ).toBeVisible();
        const online = await place();

        await context.setOffline(true);
        await expect(offlineBadge(page)).toBeVisible();
        const offline = await place();

        const near = (a: number, b: number, part: string) =>
          expect(a, `${what}: ${part}`).toBeCloseTo(b, 0);
        near(offline.logo.x, online.logo.x, "logo x");
        near(offline.logo.y, online.logo.y, "logo y");
        near(offline.header, online.header, "header height");
        near(offline.heading, online.heading, "content");
        if (offline.login && online.login) {
          near(offline.login.x, online.login.x, "login link x");
          near(offline.login.y, online.login.y, "login link y");
        }
        await expectWholeBadge(page, width, what);
        const badge = (await offlineBadge(page).boundingBox())!;
        expect(overlap(badge, offline.logo), `${what}: badge over logo`).toBe(
          false,
        );
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
          `${what}: side scroll`,
        ).toBeLessThanOrEqual(0);
      }
    }
  });
}
