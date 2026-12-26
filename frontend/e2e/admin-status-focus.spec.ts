import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

for (const enabled of [true, false]) {
  test(`account ${enabled ? "suspension" : "resumption"} confirmation preserves keyboard focus`, async ({
    page,
  }) => {
    let mutations = 0;
    let permissionReads = 0;
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method() !== "GET") {
        mutations++;
        return route.abort();
      }
      if (path === "/api/session") {
        return route.fulfill({
          json: { email: "owner@example.org", avatar: null },
        });
      }
      if (path === "/api/auth/permissions") {
        permissionReads++;
        return route.fulfill({
          json: {
            roles: ["USER", "OWNER"],
            adminConsole: true,
            adminUsers: true,
            adminActions: true,
          },
        });
      }
      if (path === "/api/admin/users") {
        return route.fulfill({
          json: {
            users: [
              {
                accountId: 42,
                email: "target@example.org",
                enabled,
                roles: ["USER"],
              },
            ],
            truncated: false,
          },
        });
      }
      return route.fulfill({ json: [] });
    });

    await page.goto("/admin");
    const users = page.getByRole("region", { name: "Benutzer", exact: true });
    await users.getByRole("searchbox").fill("example");
    const search = users.getByRole("button", { name: "Suchen", exact: true });
    await search.focus();
    await page.keyboard.press("Enter");
    await users.locator("summary").focus();
    await page.keyboard.press("Enter");

    const action = users.getByRole("button", {
      name: enabled ? "Konto sperren" : "Konto entsperren",
      exact: true,
    });
    await action.focus();
    await page.keyboard.press("Enter");
    const cancel = users.getByRole("button", {
      name: "Abbrechen",
      exact: true,
    });
    const confirm = users.getByRole("button", {
      name: "Änderung bestätigen",
      exact: true,
    });
    await expect(cancel).toBeFocused();
    // Mobile native controls can emit window focus as their popup closes,
    // while the document remains visible. This must not reset the chosen user.
    const readsBeforeFocus = permissionReads;
    await page.evaluate(async () => {
      window.dispatchEvent(new Event("focus"));
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    });
    await expect(cancel).toBeVisible();
    expect(permissionReads).toBe(readsBeforeFocus);
    await page.keyboard.press("Shift+Tab");
    await expect(confirm).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(action).toBeFocused();
    await expect(cancel).toHaveCount(0);

    // Reopening must focus the newly rendered Cancel button as well.
    await page.keyboard.press("Enter");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(action).toBeFocused();
    expect(mutations).toBe(0);
  });
}
