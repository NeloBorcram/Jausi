import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const login = resolve("../infra/identity/themes/jausi/login");
const styles = readFileSync(resolve(login, "theme.properties"), "utf8")
  .match(/^styles=(.+)$/m)![1]
  .trim()
  .split(/\s+/);

// Keycloak 26.8.4 login fragments (social-providers.ftl, buttons.ftl, login-config-totp.ftl).
// https://github.com/keycloak/keycloak/tree/26.8.4/themes/src/main/resources/theme/keycloak.v2/login
// Set KEYCLOAK_THEME_ROOT to the combined extracted theme/ directory of the
// keycloak-themes and keycloak-themes-vendor JARs to include the full cascade.
for (const width of [320, 360, 390, 1280]) {
  test(`Keycloak sign-in and OTP controls at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.setContent(`
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style id="fallback">
        * { box-sizing: border-box }
        body { margin: 0 }
        @media (min-width: 1200px) {
          .pf-v5-c-login__container { padding-inline: 98px }
        }
        .pf-v5-c-login__main-header { border-top: 4px solid blue }
        .pf-v5-c-button.pf-m-primary { background: blue }
        .pf-v5-c-alert.pf-m-info { border-top: 2px solid blue }
      </style>
      <div class="pf-v5-c-login"><div class="pf-v5-c-login__container">
        <main class="pf-v5-c-login__main">
          <div class="pf-v5-c-login__main-header"><h1 id="kc-page-title">Authentifizierungsanwendung</h1></div>
          <div class="pf-v5-c-login__main-body">
            <div class="pf-v5-c-form-control"><input id="username"></div>
            <button id="kc-login" class="pf-v5-c-button pf-m-primary pf-m-block">Anmelden</button>
            <div id="kc-social-providers">
              <a id="social-google" href="#" class="pf-v5-c-button pf-m-tertiary pf-m-block pf-v5-u-display-flex pf-v5-u-justify-content-space-between">
                <img alt="" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18'/%3E">
                <span class="pf-v5-u-m-auto">Mit Google anmelden</span>
              </a>
            </div>
            <div class="pf-v5-c-alert pf-m-inline pf-m-info"><span class="pf-v5-c-alert__title">OTP</span></div>
            <ol id="kc-totp-settings" class="pf-v5-c-list"><li>
              <div class="kc-qr-code"><img id="kc-totp-secret-qr-code" width="360" height="360" alt=""></div>
              <span id="kc-totp-secret-key">${"X".repeat(48)}</span>
            </li></ol>
            <form id="kc-totp-settings-form">
              <div class="pf-v5-c-form-control"><input id="totp"></div>
              <button id="saveTOTPBtn" class="pf-v5-c-button pf-m-primary pf-m-block">Speichern</button>
            </form>
          </div>
        </main>
      </div></div>`);
    const root = process.env.KEYCLOAK_THEME_ROOT;
    expect(styles[0]).toBe("css/styles.css");
    if (root) {
      await page.locator("#fallback").evaluate((style) => style.remove());
      for (const file of ["patternfly.min.css", "patternfly-addons.css"]) {
        await page.addStyleTag({
          path: resolve(
            root,
            "keycloak/common/resources/vendor/patternfly-v5",
            file,
          ),
        });
      }
      await page.addStyleTag({
        path: resolve(root, "keycloak.v2/login/resources", styles[0]),
      });
    }
    for (const file of styles.slice(1)) {
      await page.addStyleTag({ path: resolve(login, "resources", file) });
    }
    const google = page.getByRole("link", { name: "Mit Google anmelden" });
    await expect.soft(google.locator("img")).toBeVisible({ timeout: 500 });
    expect
      .soft(
        await google.evaluate(
          (el) => getComputedStyle(el, "::before").backgroundImage,
        ),
      )
      .toBe("none");
    for (const button of ["#kc-login", "#saveTOTPBtn"]) {
      await expect(page.locator(button)).toHaveCSS(
        "background-color",
        "rgb(107, 76, 154)",
      );
    }
    await expect(page.locator(".pf-v5-c-login__main-header")).toHaveCSS(
      "border-top-width",
      "0px",
    );
    await expect
      .soft(page.locator(".pf-m-info"))
      .toHaveCSS("border-top-color", "rgb(107, 76, 154)", { timeout: 500 });
    for (const input of ["#username", "#totp"]) {
      await expect(page.locator(input)).toHaveCSS("font-size", "16px");
    }
    if (width === 1280) {
      expect(
        (await page.locator(".pf-v5-c-login__main").boundingBox())?.width,
      ).toBe(430);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  });
}
