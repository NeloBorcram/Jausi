import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  applyButton,
  AVATAR_CHOICES,
  AVATAR_UI,
  avatarGroup,
  avatarRadio,
  cancelButton,
  chooseLanguage,
  headerBack,
  login,
  openAvatarPage,
  pickWithMouse,
  previewCircle,
  previewText,
  register,
  tileBox,
  trackAvatarPuts,
  uniqueEmail,
} from "./helpers";

// #174 (v3): the avatar page with a large preview. Choosing only changes the preview;
// "Übernehmen" saves and returns to the account page; "Abbrechen", Escape and browser back
// discard. The English texts and the layout are in avatar-preview-layout.spec.ts, a failed save
// in avatar-followup.spec.ts, the floating back button in back-button.spec.ts.

type Lang = "de" | "en";

/** The account control at the right end of the header. */
function headerAvatar(page: Page, lang: Lang = "de"): Locator {
  return page
    .getByRole("banner")
    .getByRole("button", { name: AVATAR_UI[lang].menu, exact: true });
}

async function fresh(page: Page, lang: Lang = "de") {
  const email = uniqueEmail();
  await register(page, email);
  if (lang === "en") await chooseLanguage(page, "English");
  await openAvatarPage(page, lang);
  return email;
}

/** Chooses a figure, applies it and ends on the account page. */
async function saveFigure(page: Page, name: string) {
  await pickWithMouse(page, name);
  await applyButton(page).click();
  await expect(page).toHaveURL(/\/account$/);
}

function status(page: Page, text: string): Locator {
  return page.getByRole("status").filter({ hasText: text });
}

test.describe("flow", () => {
  test("opens on the saved figure: new account shows the initial, apply disabled", async ({
    page,
  }) => {
    const puts = trackAvatarPuts(page);
    await fresh(page);
    // The keyboard starts at the chosen tile.
    await expect(avatarRadio(page, "Initiale")).toBeFocused();
    const group = avatarGroup(page);
    await expect(group).toBeVisible();
    await expect(group.getByRole("radio")).toHaveCount(10);
    await expect(avatarRadio(page, "Initiale")).toBeChecked();
    const circle = (await previewCircle(page))!;
    expect(circle, "preview circle").not.toBeNull();
    expect(circle.img, "initial is a letter, not a picture").toBeNull();
    expect(circle.text).toBe("E");
    expect(await previewText(page, "Initiale")).not.toBeNull();
    expect(await previewText(page, "Dein Anfangsbuchstabe.")).not.toBeNull();
    await expect(applyButton(page)).toBeDisabled();
    expect(
      await applyButton(page).evaluate(
        (b) => (b as HTMLButtonElement).disabled,
      ),
    ).toBe(true);
    await expect(cancelButton(page)).toBeEnabled();
    // Tile pictures are decorative.
    const alts = await group
      .locator("img")
      .evaluateAll((els) => els.map((e) => e.getAttribute("alt")));
    expect(alts).toHaveLength(9);
    for (const alt of alts) expect(alt).toBe("");
    expect(puts).toEqual([]);
  });

  test("choosing changes only the preview: nothing saved, header unchanged, apply on and off", async ({
    page,
  }) => {
    const puts = trackAvatarPuts(page);
    await fresh(page);
    await expect(headerAvatar(page)).toHaveText(/E/);

    // Moving the mouse over a tile does not choose it.
    const peri = await tileBox(avatarRadio(page, "Peri"));
    await page.mouse.move(peri.x + peri.width / 2, peri.y + peri.height / 2);
    await expect(avatarRadio(page, "Peri")).not.toBeChecked();
    await expect(applyButton(page)).toBeDisabled();

    await pickWithMouse(page, "Käsi");
    const circle = (await previewCircle(page))!;
    expect(circle.img!.src).toMatch(/kaesi/);
    expect(circle.img!.alt, "decorative").toBe("");
    expect(await previewText(page, "Käsi")).not.toBeNull();
    expect(await previewText(page, "Verspielt und gemütlich.")).not.toBeNull();
    await expect(applyButton(page)).toBeEnabled();
    await expect(headerAvatar(page).locator("img")).toHaveCount(0);
    await expect(headerAvatar(page)).toHaveText(/E/);

    // Back to the saved figure: apply is off again.
    await pickWithMouse(page, "Initiale");
    await expect(applyButton(page)).toBeDisabled();
    expect((await previewCircle(page))!.img).toBeNull();
    expect(puts).toEqual([]);
  });

  test("apply saves, leads to the account page with the status, focus on 'Avatar ändern', header follows", async ({
    page,
  }) => {
    await fresh(page);
    const request = page.waitForRequest(
      (r) => r.url().endsWith("/api/account/avatar") && r.method() === "PUT",
    );
    await pickWithMouse(page, "Apfi");
    await applyButton(page).click();
    expect((await request).postDataJSON()).toEqual({ avatar: "apfi" });

    await expect(page).toHaveURL(/\/account$/);
    await expect(status(page, "Avatar gespeichert")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Avatar ändern", exact: true }),
    ).toBeFocused();
    await expect(headerAvatar(page).locator("img")).toHaveAttribute(
      "src",
      /apfi/,
      { timeout: 1000 },
    );
    await expect(headerAvatar(page).locator("img")).toHaveAttribute("alt", "");
    const head = page.locator(".account-head .account-avatar img");
    await expect(head).toHaveAttribute("src", /apfi/);
  });

  test("stored for the account: survives reload and a login on another device", async ({
    page,
    browser,
  }) => {
    const email = await fresh(page);
    await saveFigure(page, "Broc");
    await page.reload();
    await expect(headerAvatar(page).locator("img")).toHaveAttribute(
      "src",
      /broc/,
    );

    const other = await browser.newContext();
    const device = await other.newPage();
    await login(device, email);
    await expect(headerAvatar(device).locator("img")).toHaveAttribute(
      "src",
      /broc/,
    );
    await openAvatarPage(device);
    await expect(avatarRadio(device, "Broc")).toBeChecked();
    expect((await previewCircle(device))!.img!.src).toMatch(/broc/);
    await expect(applyButton(device)).toBeDisabled();
    await other.close();
  });

  test("back to the initial saves null and the header shows the letter again", async ({
    page,
  }) => {
    await fresh(page);
    await saveFigure(page, "Peri");
    await openAvatarPage(page);
    await expect(avatarRadio(page, "Peri")).toBeChecked();
    const request = page.waitForRequest(
      (r) => r.url().endsWith("/api/account/avatar") && r.method() === "PUT",
    );
    await saveFigure(page, "Initiale");
    expect((await request).postDataJSON()).toEqual({ avatar: null });
    await expect(headerAvatar(page).locator("img")).toHaveCount(0, {
      timeout: 1000,
    });
    await expect(headerAvatar(page)).toHaveText(/^\s*E\s*$/);
  });

  test("cancel, Escape, browser back and the back button discard the choice without asking", async ({
    page,
  }) => {
    const puts = trackAvatarPuts(page);
    await fresh(page);
    await saveFigure(page, "Semmi");
    await expect(status(page, "Avatar gespeichert")).toBeVisible();
    let dialog = false;
    page.on("dialog", () => (dialog = true));

    for (const how of [
      "Abbrechen",
      "Escape",
      "Browser-Zurück",
      "Zurück zu Konto",
    ] as const) {
      await openAvatarPage(page);
      // Shows the saved figure, also after the choice was discarded before.
      await expect(avatarRadio(page, "Semmi"), how).toBeChecked();
      expect((await previewCircle(page))!.img!.src).toMatch(/semmi/);
      await pickWithMouse(page, "Beeri");

      if (how === "Abbrechen") await cancelButton(page).click();
      else if (how === "Escape") await page.keyboard.press("Escape");
      else if (how === "Browser-Zurück") await page.goBack();
      else await headerBack(page, "Konto").click();

      await expect(page, how).toHaveURL(/\/account$/);
      if (how === "Abbrechen" || how === "Escape")
        await expect(
          page.getByRole("button", { name: "Avatar ändern", exact: true }),
          how,
        ).toBeFocused();
      await expect(status(page, "Avatar gespeichert"), how).toHaveCount(0);
      await expect(headerAvatar(page).locator("img"), how).toHaveAttribute(
        "src",
        /semmi/,
      );
    }
    await openAvatarPage(page);
    await expect(avatarRadio(page, "Semmi")).toBeChecked();
    expect(dialog, "no confirmation").toBe(false);
    expect(puts, "only the first save").toHaveLength(1);
  });

  test("saving: apply disabled, choice locked, label stays; then done", async ({
    page,
  }) => {
    await fresh(page);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/account/avatar", async (route) => {
      await gate;
      await route.continue();
    });
    await pickWithMouse(page, "Brezi");
    await applyButton(page).click();
    await expect(applyButton(page)).toBeDisabled();
    await expect(applyButton(page)).toHaveText("Übernehmen");
    for (const radio of await avatarGroup(page).getByRole("radio").all())
      await expect(radio).toBeDisabled();
    release();
    await expect(page).toHaveURL(/\/account$/);
  });
});

test.describe("keyboard and screen reader", () => {
  test("all ten names and sayings in the preview and once in the live region", async ({
    page,
  }) => {
    await fresh(page);
    // Opening announces nothing.
    await expect(
      page.getByRole("status").filter({ hasText: "Dein Anfangsbuchstabe." }),
    ).toHaveCount(0);
    for (const choice of AVATAR_CHOICES) {
      const [name, saying] = choice.de;
      await pickWithMouse(page, name);
      expect(await previewText(page, name), `name ${name}`).not.toBeNull();
      expect(
        await previewText(page, saying),
        `saying ${saying}`,
      ).not.toBeNull();
      await expect(
        page.getByRole("status").filter({ hasText: `${name}. ${saying}` }),
      ).toHaveCount(1);
      const circle = (await previewCircle(page))!;
      if (choice.code) expect(circle.img!.src, name).toContain(choice.code);
      else expect(circle.text).toBe("E");
    }

    await pickWithMouse(page, "Käsi");
    const region = page
      .getByRole("status")
      .filter({ hasText: "Käsi. Verspielt und gemütlich." });
    await expect(region).toHaveAttribute("aria-live", "polite");
    const box = (await region.boundingBox())!;
    expect(box.width, "visually hidden").toBeLessThanOrEqual(2);
    expect(box.height, "visually hidden").toBeLessThanOrEqual(2);
    // The visible name and saying are outside, so nothing is announced twice.
    for (const text of ["Käsi", "Verspielt und gemütlich."])
      expect(
        (await previewText(page, text))!.liveAncestor,
        `${text} outside the live region`,
      ).toBe(false);
  });

  test("one tab stop for the choice, on the chosen tile; arrows move and choose with wrap; Enter on apply saves", async ({
    page,
  }) => {
    const puts = trackAvatarPuts(page);
    await fresh(page);
    // Tab through the page: back, avatar button, one radio, cancel, apply. A disabled apply
    // button is not a tab stop, so first change the choice.
    await avatarRadio(page, "Initiale").focus();
    await page.keyboard.press("ArrowRight");
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });
    // Tab starts at the top of the page, not behind the radio that had the focus.
    await page.evaluate(() => {
      const start = document.createElement("span");
      start.tabIndex = -1;
      document.body.prepend(start);
      start.focus();
    });
    const seen: string[] = [];
    for (let i = 0; i < 25 && !seen.includes("apply"); i++) {
      await page.keyboard.press("Tab");
      const label = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el) return "";
        if (
          el.getAttribute("role") === "radio" ||
          (el as HTMLInputElement).type === "radio"
        )
          return "radio";
        const text = (
          el.getAttribute("aria-label") ??
          el.textContent ??
          ""
        ).trim();
        if (text === "Zurück zu Konto") return "back";
        if (text === "Konto-Menü") return "menu";
        if (text === "Abbrechen") return "cancel";
        if (text === "Übernehmen") return "apply";
        return "other";
      });
      seen.push(label);
    }
    const relevant = seen.filter((s) => s !== "other");
    expect(relevant).toEqual(["back", "menu", "radio", "cancel", "apply"]);

    // Arrow keys: all four directions, wrapping, only the preview changes.
    await avatarRadio(page, "Initiale").focus();
    const order = await avatarGroup(page)
      .getByRole("radio")
      .evaluateAll((els) =>
        els.map((el) => {
          const id = el.getAttribute("id");
          const label = id
            ? document.querySelector(`label[for="${id}"]`)
            : null;
          return (
            el.getAttribute("aria-label") ??
            label?.textContent ??
            ""
          ).trim();
        }),
      );
    expect(order.length).toBe(10);
    const at = (name: string) => order.indexOf(name);
    const start = at("Initiale");
    for (const [key, step] of [
      ["ArrowRight", 1],
      ["ArrowDown", 1],
      ["ArrowLeft", -1],
      ["ArrowUp", -1],
    ] as const) {
      await avatarRadio(page, "Initiale").focus();
      await page.keyboard.press(key);
      const expected = order[(start + step + 10) % 10];
      await expect(avatarRadio(page, expected)).toBeChecked();
      await expect(avatarRadio(page, expected)).toBeFocused();
      expect(await previewText(page, expected), key).not.toBeNull();
      await pickWithMouse(page, "Initiale");
    }
    // Wrap: from the last tile to the first and back.
    const last = order[9];
    const first = order[0];
    await avatarRadio(page, last).focus();
    await page.keyboard.press("ArrowRight");
    await expect(avatarRadio(page, first)).toBeChecked();
    await page.keyboard.press("ArrowLeft");
    await expect(avatarRadio(page, last)).toBeChecked();
    expect(puts, "arrow keys never save").toEqual([]);

    // Save without the mouse.
    await avatarRadio(page, "Initiale").focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(applyButton(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/account$/);
    await expect(status(page, "Avatar gespeichert")).toBeVisible();
  });
});

test.describe("offline", () => {
  test("choosing works offline, apply disabled, one hint; online again without reload; cancel works offline", async ({
    page,
    context,
  }) => {
    const puts = trackAvatarPuts(page);
    await fresh(page);
    await saveFigure(page, "Beeri");
    await openAvatarPage(page);
    await context.setOffline(true);

    const hint = page
      .getByRole("status")
      .filter({ hasText: AVATAR_UI.de.offline });
    await expect(hint).toBeVisible();
    await expect(hint).toHaveCount(1);
    for (const radio of await avatarGroup(page).getByRole("radio").all())
      await expect(radio).toBeEnabled();
    await pickWithMouse(page, "Käsi");
    expect(await previewText(page, "Käsi")).not.toBeNull();
    await expect(applyButton(page)).toBeDisabled();
    await expect(cancelButton(page)).toBeEnabled();
    // The header keeps the saved figure, not the initial.
    await expect(headerAvatar(page).locator("img")).toHaveAttribute(
      "src",
      /beeri/,
    );

    await context.setOffline(false);
    await expect(hint).toHaveCount(0);
    await expect(applyButton(page)).toBeEnabled();
    await expect(avatarRadio(page, "Käsi")).toBeChecked();
    expect((await previewCircle(page))!.img!.src).toMatch(/kaesi/);
    expect(puts).toHaveLength(1);

    await context.setOffline(true);
    await expect(hint).toBeVisible();
    await cancelButton(page).click();
    await expect(page).toHaveURL(/\/account$/);
  });
});

test("axe: unchanged and changed online, changed offline, English", async ({
  page,
  context,
}) => {
  await fresh(page);
  const check = async (what: string) => {
    const { violations } = await new AxeBuilder({ page })
      // One call: withTags and withRules would replace each other.
      .options({
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        rules: { "label-content-name-mismatch": { enabled: true } },
      })
      .analyze();
    expect(violations, what).toEqual([]);
  };
  await check("unchanged");
  await pickWithMouse(page, "Käsi");
  await check("changed");
  await context.setOffline(true);
  await expect(status(page, AVATAR_UI.de.offline)).toBeVisible();
  await check("changed, offline");
  await context.setOffline(false);
  await expect(status(page, AVATAR_UI.de.offline)).toHaveCount(0);
  await chooseLanguage(page, "English");
  await check("English");
});
