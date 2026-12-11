import { expect, test, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// On reload the header must not jump: while GET /api/session is still pending the logo
// already sits where it stays once the session is known. The session answer is delayed
// on purpose so the loading state can be measured. Every frame counts, the first included.

const DELAY_MS = 1500;
const WIDTHS = [320, 768, 1280];

async function delaySession(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === "/api/session",
    async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
      await route.continue().catch(() => undefined);
    },
  );
}

/**
 * Records the header from the first frame on: every change of the logo position or of the
 * presence of the main navigation, one entry per animation frame. A jump that is gone
 * before a test step could look is still in this log.
 */
async function recordHeader(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const log: string[] = [];
    (window as unknown as { __headerLog: string[] }).__headerLog = log;
    const sample = () => {
      const brand = document.querySelector("header .brand");
      if (brand) {
        const x = Math.round(brand.getBoundingClientRect().x);
        const entry = `${location.pathname} x=${x}${document.querySelector("header nav") ? " with nav" : ""}`;
        if (log[log.length - 1] !== entry) log.push(entry);
      }
      requestAnimationFrame(sample);
    };
    sample();
  });
}

async function headerLog(page: Page): Promise<string[]> {
  return page.evaluate(
    () => (window as unknown as { __headerLog: string[] }).__headerLog,
  );
}

async function logoX(page: Page): Promise<number> {
  const box = await page.getByRole("banner").locator(".brand").boundingBox();
  return box!.x;
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}

/** Loads the path with a delayed session answer and returns the problems found. */
async function measure(page: Page, path: string, width: number) {
  const problems: string[] = [];
  await page.setViewportSize({ width, height: 800 });
  const answered = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/session" &&
      r.request().method() === "GET",
  );
  await page.goto(path, { waitUntil: "domcontentloaded" });
  const brand = page.getByRole("banner").locator(".brand");
  await expect(brand).toBeVisible();
  const loading = await logoX(page);
  const loadingOverflow = await horizontalOverflow(page);
  await answered;
  // Let Vue apply the new state and the browser lay it out.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 100))),
  );
  const loaded = await logoX(page);
  const loadedOverflow = await horizontalOverflow(page);
  const where = `${path} at ${width}px`;
  // A redirect (e.g. / to /login when signed out) is a page change, not a jump: only
  // the frames of the page that stays count.
  const finalPath = await page.evaluate(() => location.pathname);
  const frames = (await headerLog(page)).filter((f) =>
    f.startsWith(`${finalPath} `),
  );
  if (frames.length !== 1)
    problems.push(
      `${where}: header changes from frame to frame: ${frames.join(" -> ")}`,
    );
  if (Math.abs(loading - loaded) > 1)
    problems.push(
      `${where}: logo x ${loading.toFixed(1)} while loading, ${loaded.toFixed(1)} after`,
    );
  if (loadingOverflow > 0)
    problems.push(`${where}: scrolls sideways while loading`);
  if (loadedOverflow > 0) problems.push(`${where}: scrolls sideways after`);
  return problems;
}

test.describe("header while the session loads", () => {
  test("signed out: the logo keeps its place on /, /login and /register", async ({
    page,
  }) => {
    await delaySession(page);
    await recordHeader(page);
    const problems: string[] = [];
    for (const width of WIDTHS)
      for (const path of ["/", "/login", "/register"])
        problems.push(...(await measure(page, path, width)));
    expect(problems).toEqual([]);
  });

  test("signed in: the logo keeps its place on / and /recipes", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await delaySession(page);
    await recordHeader(page);
    const problems: string[] = [];
    for (const width of WIDTHS)
      for (const path of ["/", "/recipes"])
        problems.push(...(await measure(page, path, width)));
    expect(problems).toEqual([]);
  });

  // Signed in, but nothing of the account is stored on this device (e.g. site data cleared
  // while the session cookie stays).
  test("signed in without a stored account: the logo keeps its place", async ({
    page,
  }) => {
    await register(page, uniqueEmail());
    await delaySession(page);
    await page.addInitScript(() => localStorage.clear());
    await recordHeader(page);
    const problems: string[] = [];
    for (const width of WIDTHS)
      for (const path of ["/", "/recipes"])
        problems.push(...(await measure(page, path, width)));
    expect(problems).toEqual([]);
  });
});
