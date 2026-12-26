import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

for (const width of [320, 360]) {
  test(`administration is usable at ${width}px, with local audit filters`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    const longEmail = `${"very-long-test-".repeat(7)}@example.org`;
    let userRequests = 0;
    let auditRequests = 0;

    await page.route("**/api/session", async (route) => {
      if (route.request().method() !== "GET") return route.abort();
      await route.fulfill({
        json: { email: "owner@example.org", avatar: null },
      });
    });
    // A real backend has no session cookie for these mocked accounts. Isolate
    // background offline preload from the administrative test fixtures.
    for (const path of ["recipes", "pantry"]) {
      await page.route(`**/api/${path}`, (route) =>
        route.fulfill({ json: [] }),
      );
    }
    await page.route("**/api/auth/permissions", (route) =>
      route.fulfill({
        json: {
          roles: ["USER", "OWNER"],
          adminConsole: true,
          adminUsers: true,
        },
      }),
    );
    await page.route(
      (url) => url.pathname === "/api/admin/users",
      async (route) => {
        userRequests++;
        expect(route.request().method()).toBe("GET");
        expect(new URL(route.request().url()).searchParams.get("q")).toBe(
          "example",
        );
        await route.fulfill({
          json: {
            users: [
              {
                accountId: 42,
                email: longEmail,
                enabled: true,
                roles: ["USER"],
              },
              {
                accountId: 43,
                email: "second@example.org",
                enabled: false,
                roles: ["USER"],
              },
            ],
            truncated: false,
          },
        });
      },
    );
    await page.route(
      (url) => url.pathname === "/api/admin/audit",
      async (route) => {
        auditRequests++;
        expect(route.request().method()).toBe("GET");
        await route.fulfill({
          json: [
            {
              id: 2,
              actorAccountId: 42,
              targetAccountId: 43,
              action: "ACCOUNT_SUSPEND",
              occurredAt: "2026-12-01T10:00:00Z",
              outcome: "SUCCESS",
            },
            {
              id: 1,
              actorAccountId: 42,
              targetAccountId: null,
              action: "AUDIT_READ",
              occurredAt: "2026-12-01T09:00:00Z",
              outcome: "DENIED",
            },
          ],
        });
      },
    );

    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: "Verwaltung", exact: true }),
    ).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Verwaltungsbereiche" });
    await nav.locator('a[href="#admin-access-title"]').click();
    const access = page.getByRole("region", {
      name: "Dein Verwaltungszugriff",
      exact: true,
    });
    await expect(access.getByText("Eigentümer", { exact: true })).toBeVisible();
    await expect(
      access.getByText("Benutzerübersicht (nur lesen)"),
    ).toBeVisible();
    await expect(access.getByText("Audit-Protokoll (nur lesen)")).toBeVisible();
    await expect(access.getByRole("button")).toHaveCount(0);
    expect(userRequests).toBe(0);
    expect(auditRequests).toBe(0);
    const users = page.getByRole("region", { name: "Benutzer", exact: true });
    const audit = page.getByRole("region", { name: "Audit-Protokoll" });
    await expect(nav).toBeVisible();
    const link = nav.getByRole("link", { name: "Benutzer" });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(
      users.getByRole("heading", { name: "Benutzer", exact: true }),
    ).toBeFocused();
    expect(new URL(page.url()).pathname).toBe("/admin");

    const field = users.getByRole("searchbox");
    const submit = users.getByRole("button", { name: "Suchen", exact: true });
    await expect(submit).toBeDisabled();
    await field.fill("example");
    expect(userRequests).toBe(0);
    await submit.click();
    await expect(users.getByRole("heading", { name: longEmail })).toBeVisible();
    await expect(users.getByText("2 passende Konten")).toBeVisible();
    await expect(users.getByText("Deaktiviert", { exact: true })).toBeVisible();
    expect(userRequests).toBe(1);
    for (const control of [field, submit]) {
      const box = await control.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width + 1);
    }

    const auditLink = nav.getByRole("link", { name: "Audit-Protokoll" });
    await auditLink.focus();
    await page.keyboard.press("Enter");
    await expect(
      audit.getByRole("heading", { name: "Audit-Protokoll" }),
    ).toBeFocused();
    expect(auditRequests).toBe(0);
    await audit.getByRole("button", { name: "Protokoll laden" }).click();
    await expect(audit.getByRole("listitem")).toHaveCount(2);
    await audit
      .getByLabel("Aktion", { exact: true })
      .selectOption("ACCOUNT_SUSPEND");
    await expect(audit.getByRole("listitem")).toHaveCount(1);
    await audit.getByLabel("Ergebnis", { exact: true }).selectOption("DENIED");
    await expect(
      audit.getByText("Keine geladenen Ereignisse entsprechen den Filtern."),
    ).toBeVisible();
    await expect(audit.getByRole("listitem")).toHaveCount(0);
    expect(auditRequests).toBe(1);

    // All four filters are combined on the already-loaded records. Account IDs
    // are exact canonical matches; a targetless event matches only without a target filter.
    const action = audit.getByLabel("Aktion", { exact: true });
    const outcome = audit.getByLabel("Ergebnis", { exact: true });
    const actor = audit.getByLabel("Nach Akteur-Konto-ID filtern", {
      exact: true,
    });
    const target = audit.getByLabel("Nach Zielkonto-ID filtern", {
      exact: true,
    });
    await expect(actor).toHaveAttribute("inputmode", "numeric");
    await expect(target).toHaveAttribute("inputmode", "numeric");
    await expect(
      audit.getByText(
        "Filter gelten nur für geladene Ereignisse. Genaue Konto-ID eingeben oder leer lassen.",
      ),
    ).toBeVisible();

    await outcome.selectOption("SUCCESS");
    await expect(audit.getByRole("listitem")).toHaveCount(1);
    await actor.fill("4");
    await expect(audit.getByRole("listitem")).toHaveCount(0);
    await actor.fill("42");
    await target.fill("4");
    await expect(audit.getByRole("listitem")).toHaveCount(0);
    await target.fill("043");
    await expect(audit.getByRole("listitem")).toHaveCount(0);
    await target.fill("43");
    await expect(audit.getByRole("listitem")).toHaveCount(1);
    await expect(
      audit.getByText("1 von 2 geladenen Ereignissen"),
    ).toBeVisible();

    await action.selectOption("AUDIT_READ");
    await outcome.selectOption("DENIED");
    await expect(audit.getByRole("listitem")).toHaveCount(0);
    await target.clear();
    await expect(audit.getByRole("listitem")).toHaveCount(1);
    await expect(
      audit.getByText("Kein Zielkonto", { exact: true }),
    ).toBeVisible();
    await actor.clear();
    await action.selectOption("");
    await outcome.selectOption("");
    await expect(audit.getByRole("listitem")).toHaveCount(2);
    expect(auditRequests).toBe(1);

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    for (const control of [
      link,
      auditLink,
      audit.getByLabel("Aktion", { exact: true }),
      audit.getByLabel("Ergebnis", { exact: true }),
      actor,
      target,
    ]) {
      const box = await control.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width + 1);
    }
  });
}
