import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  addIngredient,
  offlineBadge,
  offlinePopover,
  register,
  uniqueEmail,
} from "./helpers";

// One term everywhere (decision Roger, #165 follow-up): the mark reads "Offline" at every
// width, the icon is a crossed-out cloud, and no page says "Keine Verbindung".

/** Registers, saves one recipe and one pantry item, so every page has a local copy. */
async function dataLoaded(page: Page): Promise<string> {
  await register(page, uniqueEmail());
  await addIngredient(page, "Reis");
  await expect(page.getByText("Reis", { exact: true })).toBeVisible();
  await page.goto("/recipes/new");
  await page.getByLabel("Name", { exact: true }).fill("Reisgericht");
  await addIngredient(page, "Reis");
  await page
    .getByRole("textbox", { name: "Zubereitung", exact: true })
    .fill("Kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("button", { name: "Löschen", exact: true }),
  ).toBeVisible();
  const recipeUrl = new URL(page.url()).pathname;
  await page.goto("/recipes");
  await expect(page.getByRole("link", { name: "Reisgericht" })).toBeVisible();
  await page.goto("/pantry");
  await expect(page.getByText("Reis", { exact: true })).toBeVisible();
  return recipeUrl;
}

async function noKeineVerbindung(page: Page): Promise<void> {
  await expect(
    page
      .getByText(/keine Verbindung|nur mit Verbindung|ohne Verbindung/i)
      .filter({
        visible: true,
      }),
  ).toHaveCount(0);
}

async function scan(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

for (const width of [320, 480, 1280]) {
  test(`at ${width} px the mark reads 'Offline' with a crossed-out cloud; pantry, recipes and recipe never say 'Keine Verbindung'`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const recipeUrl = await dataLoaded(page);
    await context.setOffline(true);

    for (const [link, check] of [
      [
        "Rezepte",
        () =>
          expect(page.getByRole("link", { name: "Reisgericht" })).toBeVisible(),
      ],
      [
        "Vorrat",
        () => expect(page.getByText("Reis", { exact: true })).toBeVisible(),
      ],
    ] as const) {
      const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
      if (await nav.getByRole("link", { name: link }).isVisible()) {
        await nav.getByRole("link", { name: link }).click();
      } else {
        await page.goto(link === "Rezepte" ? "/recipes" : "/pantry");
      }
      await check();
      const badge = offlineBadge(page);
      await expect(badge).toBeVisible();
      await expect(badge).toHaveText("Offline");
      const icon = badge.locator("svg");
      await expect(icon).toHaveCount(1);
      await expect(icon).toBeVisible();
      await expect(icon).toHaveAttribute("data-icon", "cloud-off");
      await expect(icon).toHaveAttribute("aria-hidden", "true");
      await expect(badge.getByText("Offline", { exact: true })).toBeInViewport({
        ratio: 1,
      });
      await expect(icon).toBeInViewport({ ratio: 1 });
      await noKeineVerbindung(page);
      await scan(page);
    }

    const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
    if (await nav.getByRole("link", { name: "Rezepte" }).isVisible()) {
      await nav.getByRole("link", { name: "Rezepte" }).click();
    } else {
      await page.goto("/recipes");
    }
    await page.getByRole("link", { name: "Reisgericht" }).click();
    await expect(page).toHaveURL(recipeUrl);
    await expect(
      page
        .getByRole("main")
        .getByText(
          "Offline: Bearbeiten und Löschen sind gerade nicht möglich.",
          { exact: true },
        ),
    ).toBeVisible();
    await expect(offlineBadge(page)).toHaveText("Offline");
    await noKeineVerbindung(page);
    await scan(page);
  });
}

test("the popover is titled 'Offline' and explains what offline means; axe finds nothing", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await dataLoaded(page);
  await context.setOffline(true);
  await offlineBadge(page).click();
  const popover = offlinePopover(page);
  await expect(popover).toBeVisible();
  await expect(
    popover.getByText("Offline – nur lesen", { exact: true }),
  ).toBeVisible();
  await expect(
    popover.getByText(
      "Offline heißt: keine Verbindung zum Server. Du kannst alles lesen, aber nichts ändern.",
    ),
  ).toBeVisible();
  await expect(
    popover.getByText(/Stand: \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/),
  ).toBeVisible();
  await scan(page);
});

// UX finding on #192: signed out between 480 and 1023 px the mark showed only the cloud.
// Like at 479 and 1024 px it reads "Offline" next to the cloud, on one header line.
for (const width of [479, 480, 768, 1023, 1024]) {
  test(`signed out on /login at ${width} px the mark reads 'Offline' with the cloud on one header line`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
    const header = page.getByRole("banner");
    const onlineHeight = (await header.boundingBox())!.height;

    await context.setOffline(true);

    const badge = offlineBadge(page);
    await expect(badge).toHaveText("Offline");
    const text = badge.getByText("Offline", { exact: true });
    const icon = badge.locator("svg");
    await expect(text).toBeInViewport({ ratio: 1 });
    await expect(icon).toBeInViewport({ ratio: 1 });
    const textBox = (await text.boundingBox())!;
    const iconBox = (await icon.boundingBox())!;
    expect(textBox.width).toBeGreaterThan(iconBox.width);
    // One line: text and cloud side by side, the header as tall as online.
    expect(
      Math.abs(
        textBox.y + textBox.height / 2 - (iconBox.y + iconBox.height / 2),
      ),
    ).toBeLessThan(4);
    expect((await header.boundingBox())!.height).toBeCloseTo(onlineHeight, 0);
    // The mark never covers the logo.
    const brand = (await header.getByRole("link").first().boundingBox())!;
    const badgeBox = (await badge.boundingBox())!;
    expect(
      badgeBox.x >= brand.x + brand.width ||
        badgeBox.x + badgeBox.width <= brand.x,
    ).toBe(true);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
}
