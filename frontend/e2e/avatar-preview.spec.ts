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
// discard. UX spec: beratung/vorgaben-visuell/174-avatare.md (v3, 11.12.2026), mockup B.
// Replaces avatar.spec.ts (v2: grid that saved at once).

type Lang = "de" | "en";
const LANGS: Lang[] = ["de", "en"];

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

  test("the mockup label 'KI-Mockup' is not part of the app", async ({
    page,
  }) => {
    await fresh(page);
    await expect(page.getByText(/KI-Mockup|AI mockup/i)).toHaveCount(0);
  });

  test("choosing changes only the preview: nothing saved, header unchanged, apply on and off", async ({
    page,
  }) => {
    const puts = trackAvatarPuts(page);
    await fresh(page);
    await expect(headerAvatar(page)).toHaveText(/E/);

    await pickWithMouse(page, "Käsi");
    const circle = (await previewCircle(page))!;
    expect(circle.img!.src).toMatch(/kaesi/);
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
    // The message goes away by itself (4 s).
    await expect(status(page, "Avatar gespeichert")).toHaveCount(0, {
      timeout: 7000,
    });
  });

  test("header avatar: 44 x 44 and in place while choosing and after apply", async ({
    page,
  }) => {
    await fresh(page);
    const before = (await headerAvatar(page).boundingBox())!;
    expect(before.width).toBe(44);
    expect(before.height).toBe(44);
    await pickWithMouse(page, "Broc");
    expect(await headerAvatar(page).boundingBox()).toEqual(before);
    await applyButton(page).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(headerAvatar(page).locator("img")).toHaveAttribute(
      "src",
      /broc/,
    );
    const after = (await headerAvatar(page).boundingBox())!;
    expect(after.width).toBe(44);
    expect(after.height).toBe(44);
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

  for (const how of ["Abbrechen", "Escape", "Browser-Zurück"] as const) {
    test(`${how} discards the choice without asking and returns to the account page`, async ({
      page,
    }) => {
      const puts = trackAvatarPuts(page);
      await fresh(page);
      await saveFigure(page, "Semmi");
      await openAvatarPage(page);
      await pickWithMouse(page, "Beeri");
      let dialog = false;
      page.on("dialog", () => (dialog = true));

      if (how === "Abbrechen") await cancelButton(page).click();
      else if (how === "Escape") await page.keyboard.press("Escape");
      else await page.goBack();

      await expect(page).toHaveURL(/\/account$/);
      if (how !== "Browser-Zurück")
        await expect(
          page.getByRole("button", { name: "Avatar ändern", exact: true }),
        ).toBeFocused();
      await expect(status(page, "Avatar gespeichert")).toHaveCount(0);
      await expect(headerAvatar(page).locator("img")).toHaveAttribute(
        "src",
        /semmi/,
      );
      expect(dialog, "no confirmation").toBe(false);
      expect(puts, "only the first save").toHaveLength(1);
      // Reopening shows the saved figure again.
      await openAvatarPage(page);
      await expect(avatarRadio(page, "Semmi")).toBeChecked();
      expect((await previewCircle(page))!.img!.src).toMatch(/semmi/);
    });
  }

  test("the header back button '‹ Konto' leads to the account page", async ({
    page,
  }) => {
    await fresh(page);
    await pickWithMouse(page, "Peri");
    const back = headerBack(page, "Konto");
    await expect(back).toHaveText("‹ Konto");
    await back.click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(headerAvatar(page).locator("img")).toHaveCount(0);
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

  test("server error: alert above the buttons, choice stays in the preview, header unchanged", async ({
    page,
  }) => {
    await fresh(page);
    await saveFigure(page, "Semmi");
    await openAvatarPage(page);
    await page.route("**/api/account/avatar", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: '{"error":{"code":"INTERNAL"}}',
      }),
    );
    await pickWithMouse(page, "Käsi");
    await applyButton(page).click();

    const alert = page
      .getByRole("alert")
      .filter({ hasText: AVATAR_UI.de.failed });
    await expect(alert).toHaveText(AVATAR_UI.de.failed);
    await expect(page).toHaveURL(/\/account\/avatar$/);
    await expect(avatarRadio(page, "Käsi")).toBeChecked();
    expect((await previewCircle(page))!.img!.src).toMatch(/kaesi/);
    await expect(headerAvatar(page).locator("img")).toHaveAttribute(
      "src",
      /semmi/,
    );
    await expect(applyButton(page)).toBeEnabled();
    const a = (await alert.boundingBox())!;
    const b = (await applyButton(page).boundingBox())!;
    expect(a.y + a.height, "alert above the buttons").toBeLessThanOrEqual(b.y);
    const g = (await avatarGroup(page).boundingBox())!;
    expect(a.y, "alert below the choice").toBeGreaterThanOrEqual(
      g.y + g.height,
    );
  });

  test("English error text", async ({ page }) => {
    await fresh(page, "en");
    await page.route("**/api/account/avatar", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: "{}",
      }),
    );
    await pickWithMouse(page, "Apfi");
    await applyButton(page, "en").click();
    await expect(page.getByRole("alert")).toHaveText(AVATAR_UI.en.failed);
  });

  test("network lost while saving: error, choice stays, header unchanged", async ({
    page,
  }) => {
    await fresh(page);
    await page.route("**/api/account/avatar", (route) => route.abort("failed"));
    await pickWithMouse(page, "Peri");
    await applyButton(page).click();
    await expect(page.getByRole("alert")).toHaveText(AVATAR_UI.de.failed);
    await expect(avatarRadio(page, "Peri")).toBeChecked();
    expect((await previewCircle(page))!.img!.src).toMatch(/peri/);
    await expect(headerAvatar(page).locator("img")).toHaveCount(0);
  });

  test("logged out, /account/avatar leads to the login", async ({ page }) => {
    await page.goto("/account/avatar");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("texts", () => {
  for (const lang of LANGS) {
    test(`all ten names and sayings in the preview and the live region (${lang})`, async ({
      page,
    }) => {
      await fresh(page, lang);
      const ui = AVATAR_UI[lang];
      await expect(
        page.getByRole("heading", { level: 1, name: ui.h1, exact: true }),
      ).toBeVisible();
      await expect(avatarGroup(page)).toBeVisible();
      await expect(applyButton(page, lang)).toHaveText(ui.apply);
      await expect(cancelButton(page, lang)).toHaveText(ui.cancel);
      for (const choice of AVATAR_CHOICES) {
        const [name, saying] = choice[lang];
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
    });
  }
});

test.describe("keyboard and screen reader", () => {
  test("radiogroup named 'Avatar', radios named by figure, labels contain the visible text", async ({
    page,
  }) => {
    await fresh(page);
    await expect(
      page.getByRole("main").getByRole("radiogroup").or(avatarGroup(page)),
    ).toBeVisible();
    for (const choice of AVATAR_CHOICES)
      await expect(avatarRadio(page, choice.de[0])).toBeVisible();
    await expect(applyButton(page)).toHaveAccessibleName("Übernehmen");
    await expect(cancelButton(page)).toHaveAccessibleName("Abbrechen");
    await expect(headerAvatar(page)).toHaveAccessibleName("Konto-Menü");
    const preview = (await previewCircle(page))!;
    expect(preview).not.toBeNull();
    await pickWithMouse(page, "Käsi");
    expect((await previewCircle(page))!.img!.alt).toBe("");
  });

  test("live region says '<Name>. <Saying>' after a change, not on opening, no double announcement", async ({
    page,
  }) => {
    await fresh(page);
    const live = page.getByRole("status").filter({ hasText: /\S/ });
    // Opening: nothing announced.
    await expect(
      page.getByRole("status").filter({ hasText: "Dein Anfangsbuchstabe." }),
    ).toHaveCount(0);

    await pickWithMouse(page, "Käsi");
    const region = page
      .getByRole("status")
      .filter({ hasText: "Käsi. Verspielt und gemütlich." });
    await expect(region).toHaveCount(1);
    await expect(region).toHaveAttribute("aria-live", "polite");
    const box = (await region.boundingBox())!;
    expect(box.width, "visually hidden").toBeLessThanOrEqual(2);
    expect(box.height, "visually hidden").toBeLessThanOrEqual(2);
    // The visible name and saying are not in any live region.
    const name = (await previewText(page, "Käsi"))!;
    const saying = (await previewText(page, "Verspielt und gemütlich."))!;
    expect(name.liveAncestor, "name outside live region").toBe(false);
    expect(saying.liveAncestor, "saying outside live region").toBe(false);
    // Only that one live region carries the figure's text.
    await expect(
      live.filter({ hasText: "Verspielt und gemütlich." }),
    ).toHaveCount(1);
  });

  test("one tab stop for the choice, on the chosen tile; arrows move and choose with wrap", async ({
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
    await page.mouse.click(1, 1);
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
        if (text === "Zurück zum Konto") return "back";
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
  });

  test("on opening, focus is on the heading or the chosen tile", async ({
    page,
  }) => {
    await fresh(page);
    const where = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      return {
        h1: el.tagName === "H1",
        radio:
          el.getAttribute("role") === "radio" ||
          (el as HTMLInputElement).type === "radio",
        checked:
          (el as HTMLInputElement).checked ??
          el.getAttribute("aria-checked") === "true",
      };
    });
    expect(where.h1 || (where.radio && where.checked)).toBe(true);
  });

  test("Enter on apply with the keyboard saves", async ({ page }) => {
    await fresh(page);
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
  test("choosing works offline, apply disabled, hint above the buttons; online again without reload", async ({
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
    // Permanent, directly above the buttons, not above the choice.
    const h = (await hint.boundingBox())!;
    const g = (await avatarGroup(page).boundingBox())!;
    const b = (await applyButton(page).boundingBox())!;
    expect(h.y, "below the choice").toBeGreaterThanOrEqual(g.y + g.height);
    expect(h.y + h.height, "above the buttons").toBeLessThanOrEqual(b.y);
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
  });

  test("cancel works offline", async ({ page, context }) => {
    await fresh(page);
    await context.setOffline(true);
    await pickWithMouse(page, "Brezi");
    await cancelButton(page).click();
    await expect(page).toHaveURL(/\/account$/);
  });

  test("English offline hint", async ({ page, context }) => {
    await fresh(page, "en");
    await context.setOffline(true);
    await expect(
      page.getByRole("status").filter({ hasText: AVATAR_UI.en.offline }),
    ).toBeVisible();
    await expect(applyButton(page, "en")).toBeDisabled();
  });
});

test.describe("header on the avatar page", () => {
  for (const lang of LANGS) {
    test(`back button '‹ Konto' below 480 px in place of the logo, from 480 px left of it (${lang})`, async ({
      page,
    }) => {
      await fresh(page, lang);
      const word = lang === "de" ? "Konto" : "Account";
      for (const width of [320, 360, 390, 479, 480, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const back = headerBack(page, word);
        await expect(back, `${width}`).toBeVisible();
        await expect(back).toHaveText(`‹ ${word}`);
        await expect(back).toHaveAccessibleName(
          lang === "de" ? "Zurück zum Konto" : "Back to account",
        );
        const b = (await back.boundingBox())!;
        expect(b.width, `${width}`).toBeGreaterThanOrEqual(44);
        expect(b.height, `${width}`).toBeGreaterThanOrEqual(44);
        const logo = page.getByRole("banner").locator(".brand img");
        if (width < 480)
          await expect(logo, `${width}: logo hidden`).toBeHidden();
        else {
          const l = (await logo.boundingBox())!;
          expect(b.x + b.width, `${width}: left of logo`).toBeLessThanOrEqual(
            l.x,
          );
        }
        const scroll = await page.evaluate(() => ({
          page: document.documentElement.scrollWidth > window.innerWidth,
          header:
            document.querySelector("header")!.scrollWidth >
            document.querySelector("header")!.clientWidth,
        }));
        expect(scroll, `${width}`).toEqual({ page: false, header: false });
        const avatar = (await headerAvatar(page, lang).boundingBox())!;
        expect(avatar.width).toBe(44);
        expect(
          avatar.x + avatar.width,
          `${width}: avatar inside`,
        ).toBeLessThanOrEqual(width);
      }
    });
  }

  test("word mark 'Jausi' from 400 px, none below, next to the back button", async ({
    page,
  }) => {
    await fresh(page);
    for (const width of [320, 360, 390, 399, 400, 479, 480, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const parts = await page.getByRole("banner").evaluate((h) => {
        const out: string[] = [];
        const walker = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode as Text;
          const text = node.textContent!.trim();
          const el = node.parentElement!;
          const r = el.getBoundingClientRect();
          if (
            text &&
            r.width > 2 &&
            getComputedStyle(el).visibility !== "hidden" &&
            el.closest(".brand, a[href='/'], a[href='/recipes']")
          )
            out.push(text);
        }
        return out;
      });
      if (width >= 400)
        expect(parts, `${width}`).toEqual(
          expect.arrayContaining(["Jau", "si"]),
        );
      else expect(parts, `${width}`).not.toContain("Jau");
      await expect(headerBack(page, "Konto"), `${width}`).toBeVisible();
    }
  });

  test("no extra back link in the content, only 'Abbrechen'", async ({
    page,
  }) => {
    await fresh(page);
    const extra = page
      .getByRole("main")
      .getByRole("link")
      .filter({ hasText: /‹|Zurück|Back/ })
      .or(
        page
          .getByRole("main")
          .getByRole("button")
          .filter({ hasText: /‹|Zurück|Back/ }),
      );
    await expect(extra).toHaveCount(0);
  });
});

test.describe("real mouse", () => {
  for (const width of [320, 390, 1280]) {
    test(`every tile can be pointed at and chosen at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await fresh(page);
      for (const choice of AVATAR_CHOICES) {
        const name = choice.de[0];
        const radio = avatarRadio(page, name);
        await radio.evaluate((el) => {
          const id = el.getAttribute("id");
          (
            (id ? document.querySelector(`label[for="${id}"]`) : null) ?? el
          ).scrollIntoView({ block: "center" });
        });
        const box = await tileBox(radio);
        // The tile centre and a point near each side belong to the tile, nothing covers it.
        const points = [
          [0.5, 0.5],
          [0.25, 0.5],
          [0.75, 0.5],
        ];
        for (const [fx, fy] of points) {
          const x = box.x + box.width * fx;
          const y = box.y + box.height * fy;
          const hit = await page.evaluate(
            ([px, py, wanted]) => {
              const el = document.elementFromPoint(px as number, py as number);
              const input = (el?.closest("label")?.control ??
                el?.closest("[role=radio]") ??
                el?.closest("input")) as HTMLElement | null;
              const id = input?.getAttribute("id");
              const label = id
                ? document.querySelector(`label[for="${id}"]`)
                : null;
              return (
                (
                  input?.getAttribute("aria-label") ??
                  label?.textContent ??
                  ""
                ).trim() === wanted
              );
            },
            [x, y, name] as const,
          );
          expect(hit, `${name} at ${width}: tile is hit at ${fx}`).toBe(true);
        }
        await pickWithMouse(page, name);
        expect(await previewText(page, name), name).not.toBeNull();
      }
    });
  }

  test("a real mouse move over a tile does not choose; click does", async ({
    page,
  }) => {
    await fresh(page);
    const box = await tileBox(avatarRadio(page, "Peri"));
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(avatarRadio(page, "Peri")).not.toBeChecked();
    await expect(applyButton(page)).toBeDisabled();
    await page.mouse.down();
    await page.mouse.up();
    await expect(avatarRadio(page, "Peri")).toBeChecked();
    await expect(applyButton(page)).toBeEnabled();
  });
});

test.describe("axe", () => {
  for (const lang of LANGS)
    for (const online of [true, false])
      for (const changed of [false, true]) {
        test(`${lang}, ${online ? "online" : "offline"}, ${changed ? "changed" : "unchanged"}: no violations`, async ({
          page,
          context,
        }) => {
          await fresh(page, lang);
          if (!online) {
            await context.setOffline(true);
            await expect(
              page
                .getByRole("status")
                .filter({ hasText: AVATAR_UI[lang].offline }),
            ).toBeVisible();
          }
          if (changed) await pickWithMouse(page, AVATAR_CHOICES[4][lang][0]);
          const results = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze();
          expect(results.violations).toEqual([]);
          const names = await new AxeBuilder({ page })
            .withRules(["label-content-name-mismatch"])
            .analyze();
          expect(names.violations).toEqual([]);
        });
      }
});
