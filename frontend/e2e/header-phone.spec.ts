import { expect, test, type Page } from "@playwright/test";
import { offlineBadge, offlinePopover, register, uniqueEmail } from "./helpers";

// #165: on phone widths the header keeps its height offline, nothing overlaps,
// and the open popover (deliberately above the content, #159) stays in the viewport and
// leaves the header untouched.

type Box = { x: number; y: number; width: number; height: number };

function overlap(a: Box, b: Box): boolean {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5
  );
}

async function headerHeight(page: Page) {
  return (await page.getByRole("banner").boundingBox())!.height;
}

const fmt = (b: Box) =>
  `x=${b.x.toFixed(0)}..${(b.x + b.width).toFixed(0)} y=${b.y.toFixed(0)}..${(b.y + b.height).toFixed(0)}`;

test.describe("signed in, phone widths", () => {
  test("header height is the same online and offline; popover stays in the viewport", async ({
    page,
    context,
  }) => {
    const problems: string[] = [];
    await register(page, uniqueEmail());
    for (const width of [320, 360, 390, 480]) {
      await page.setViewportSize({ width, height: 740 });
      await context.setOffline(false);
      await page.goto("/pantry");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const online = await headerHeight(page);

      await context.setOffline(true);
      const badge = offlineBadge(page);
      await expect(badge).toBeVisible();
      const offline = await headerHeight(page);
      if (Math.abs(online - offline) > 0.5)
        problems.push(`${width}px header ${online} -> ${offline}`);

      // Nothing in the header overlaps the badge (its own button is skipped).
      const bBox = (await badge.boundingBox())!;
      const others: Box[] = await badge.evaluate((el) =>
        [...document.querySelectorAll("header a, header button")]
          .filter((n) => !n.contains(el) && !el.contains(n))
          .map((n) => n.getBoundingClientRect().toJSON()),
      );
      for (const box of others)
        if (overlap(bBox, box))
          problems.push(`${width}px badge overlaps ${fmt(box)}`);

      await badge.click();
      const popover = offlinePopover(page).getByText(
        "Offline heißt: keine Verbindung zum Server. Du kannst alles lesen, aber nichts ändern.",
      );
      await expect(popover).toBeVisible();
      const p = (await popover.boundingBox())!;
      if (p.x < -0.5 || p.x + p.width > width + 0.5 || p.y < 0)
        problems.push(`${width}px popover ${fmt(p)} outside viewport`);
      if (Math.abs((await headerHeight(page)) - offline) > 0.5)
        problems.push(`${width}px header moved by the popover`);
    }
    expect(problems).toEqual([]);
  });
});

for (const path of ["/login", "/register"]) {
  test(`${path} at 320 px: header height equal and the mark does not overlap the logo`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const online = await headerHeight(page);
    await context.setOffline(true);
    const badge = offlineBadge(page);
    await expect(badge).toBeVisible();
    const offline = await headerHeight(page);
    const mark = (await badge.boundingBox())!;
    const logo = (await page
      .getByRole("banner")
      .getByRole("link")
      .first()
      .boundingBox())!;
    const problems: string[] = [];
    if (Math.abs(online - offline) > 0.5)
      problems.push(`header ${online} -> ${offline}`);
    if (overlap(mark, logo))
      problems.push(`mark ${fmt(mark)} overlaps logo ${fmt(logo)}`);
    expect(problems).toEqual([]);
  });
}

// Decision on #165: below 480 px the mark shows the lock plus the short word "Offline"
// everywhere; the accessible name stays the long one (offlineBadge finds it by that name).
async function checkShortMark(
  page: Page,
  width: number,
  online: number,
  problems: string[],
): Promise<void> {
  const badge = offlineBadge(page);
  await expect(badge).toBeVisible();
  const text = (await badge.innerText()).trim();
  if (text !== "Offline") problems.push(`${width}px text "${text}"`);
  if (!(await badge.locator("svg").isVisible()))
    problems.push(`${width}px icon not visible`);
  const offline = await headerHeight(page);
  if (Math.abs(online - offline) > 0.5)
    problems.push(`${width}px header ${online} -> ${offline}`);
  const b = (await badge.boundingBox())!;
  if (b.height < 44 || b.width < 44)
    problems.push(`${width}px mark ${b.width}x${b.height} < 44`);
  if (b.x < -0.5 || b.x + b.width > width + 0.5)
    problems.push(`${width}px mark ${fmt(b)} outside viewport`);
  const others: Box[] = await badge.evaluate((el) =>
    [...document.querySelectorAll("header a, header button, header nav")]
      .filter((n) => !n.contains(el) && !el.contains(n))
      .map((n) => n.getBoundingClientRect().toJSON()),
  );
  for (const box of others)
    if (overlap(b, box)) problems.push(`${width}px mark overlaps ${fmt(box)}`);
}

test("signed in below 480 px: the mark reads 'Offline' with the lock, same header height, no overlap", async ({
  page,
  context,
}) => {
  const problems: string[] = [];
  await register(page, uniqueEmail());
  for (const width of [320, 344, 360, 375, 390, 479]) {
    await page.setViewportSize({ width, height: 740 });
    await context.setOffline(false);
    await page.goto("/pantry");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const online = await headerHeight(page);
    await context.setOffline(true);
    await checkShortMark(page, width, online, problems);
  }
  expect(problems).toEqual([]);
});

for (const path of ["/login", "/register"]) {
  test(`${path} below 480 px: the mark reads 'Offline' with the lock, same header height, no overlap`, async ({
    page,
    context,
  }) => {
    const problems: string[] = [];
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 740 });
      await context.setOffline(false);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const online = await headerHeight(page);
      await context.setOffline(true);
      await checkShortMark(page, width, online, problems);
    }
    expect(problems).toEqual([]);
  });
}
