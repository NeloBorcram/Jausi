import { expect, test, type Page } from "@playwright/test";
import {
  applyButton,
  AVATAR_CHOICES,
  AVATAR_UI,
  avatarGroup,
  avatarRadio,
  cancelButton,
  chooseLanguage,
  openAvatarPage,
  pickWithMouse,
  previewCircle,
  previewText,
  register,
  tileBox,
  uniqueEmail,
  type Box,
} from "./helpers";

// #174 (v3) layout of the avatar page: nothing overflows, overlaps or moves, and the choice is
// not marked by colour alone.

type Lang = "de" | "en";

async function open(page: Page) {
  await register(page, uniqueEmail());
  await openAvatarPage(page);
}

async function noHorizontalScroll(page: Page, what: string) {
  const r = await page.evaluate(() => {
    const w = window.innerWidth;
    const over: string[] = [];
    for (const el of document.querySelectorAll("main *")) {
      const b = el.getBoundingClientRect();
      if (b.width > 0 && (b.right > w + 0.5 || b.left < -0.5))
        over.push(`${el.tagName}.${el.className}`);
    }
    return { scroll: document.documentElement.scrollWidth > w, over };
  });
  expect(r.scroll, `${what}: page scroll`).toBe(false);
  expect(r.over, `${what}: elements outside the viewport`).toEqual([]);
}

/** No sideways scroll; tiles and buttons are at least 44 px and do not overlap. */
async function expectLayout(page: Page, what: string) {
  await noHorizontalScroll(page, what);
  const targets: Box[] = [];
  for (const radio of await avatarGroup(page).getByRole("radio").all())
    targets.push(await tileBox(radio));
  expect(targets).toHaveLength(10);
  targets.push((await cancelButton(page).boundingBox())!);
  targets.push((await applyButton(page).boundingBox())!);
  targets.forEach((a, i) => {
    expect(a.width, `${what}: target ${i} width`).toBeGreaterThanOrEqual(44);
    expect(a.height, `${what}: target ${i} height`).toBeGreaterThanOrEqual(44);
    targets.slice(i + 1).forEach((b, j) => {
      const apart =
        a.x + a.width <= b.x + 0.5 ||
        b.x + b.width <= a.x + 0.5 ||
        a.y + a.height <= b.y + 0.5 ||
        b.y + b.height <= a.y + 0.5;
      expect(apart, `${what}: targets ${i} and ${i + 1 + j} apart`).toBe(true);
    });
  });
}

test("layout at 320, 360 and 1280 px and with 200 % text", async ({ page }) => {
  await open(page);
  const [name, saying] = AVATAR_CHOICES[6].de; // longest saying
  await pickWithMouse(page, name);
  for (const width of [360, 1280, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expectLayout(page, `${width}`);
  }
  await page.evaluate(() =>
    document.documentElement.style.setProperty(
      "font-size",
      "200%",
      "important",
    ),
  );
  await expectLayout(page, "320, 200 % text");
  for (const text of [name, saying]) {
    const t = (await previewText(page, text))!;
    expect(t, text).not.toBeNull();
    expect(t.cut, `${text} not cut`).toBe(false);
  }
});

test("nothing moves at 320 px: choosing in both languages, offline, error; all texts whole", async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 320, height: 900 });
  await open(page);
  const measure = async (lang: Lang) => {
    const circle = (await previewCircle(page))!;
    const group = (await avatarGroup(page).boundingBox())!;
    const apply = (await applyButton(page, lang).boundingBox())!;
    const cancel = (await cancelButton(page, lang).boundingBox())!;
    return {
      circleY: Math.round(circle.y),
      circleH: Math.round(circle.height),
      groupY: Math.round(group.y),
      groupH: Math.round(group.height),
      first: await tileBox(avatarGroup(page).getByRole("radio").first()),
      applyY: Math.round(apply.y),
      cancelY: Math.round(cancel.y),
      applyW: Math.round(apply.width),
    };
  };

  // Every choice, with one or two lines of saying: same places, nothing cut off.
  for (const lang of ["en", "de"] as const) {
    await chooseLanguage(page, lang === "en" ? "English" : "Deutsch");
    await expect(applyButton(page, lang)).toBeVisible();
    const reference = await measure(lang);
    for (const choice of AVATAR_CHOICES) {
      const [name, saying] = choice[lang];
      await pickWithMouse(page, name);
      expect(await measure(lang), name).toEqual(reference);
      for (const text of [name, saying]) {
        const t = (await previewText(page, text))!;
        expect(t, text).not.toBeNull();
        expect(t.ellipsis, `${text}: no ellipsis`).toBe(false);
        expect(t.cut, `${text}: not cut`).toBe(false);
      }
      await noHorizontalScroll(page, saying);
    }
  }

  // Online <-> offline.
  await pickWithMouse(page, AVATAR_CHOICES[6].de[0]);
  const reference = await measure("de");
  const hint = page
    .getByRole("status")
    .filter({ hasText: AVATAR_UI.de.offline });
  await context.setOffline(true);
  await expect(hint).toBeVisible();
  expect(await measure("de"), "offline").toEqual(reference);
  await context.setOffline(false);
  await expect(hint).toHaveCount(0);
  expect(await measure("de"), "online again").toEqual(reference);

  // Error: the buttons stay where they are.
  await page.route("**/api/account/avatar", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: "{}",
    }),
  );
  await applyButton(page).click();
  await expect(page.getByRole("alert")).toHaveText(AVATAR_UI.de.failed);
  expect(await measure("de"), "error").toEqual(reference);
});

test("the chosen tile has a tick, not only another colour", async ({
  page,
}) => {
  await open(page);
  await pickWithMouse(page, "Käsi");
  const hasTick = (name: string) =>
    avatarRadio(page, name).evaluate((el) => {
      const tile = document.querySelector(`label[for="${el.id}"]`) ?? el;
      const tick = getComputedStyle(tile, "::after").content;
      return (
        (tick !== "none" && tick !== "normal") ||
        tile.querySelector("svg, .tick, .check") !== null
      );
    });
  expect(await hasTick("Käsi"), "chosen").toBe(true);
  expect(await hasTick("Apfi"), "not chosen").toBe(false);
});
