import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block", locale: "en-US" });

async function openDirectory(
  page: Page,
  role: "OWNER" | "ADMIN",
  targeting = true,
) {
  let beta = { revision: 3, targetIds: [9] };
  const time = "2026-12-27T09:00:00Z";
  const acceptedMail = new Set<number>();
  const mailStatus = (target: number) => ({
    member: beta.targetIds.includes(target),
    relayConfigured: true,
    canSend: beta.targetIds.includes(target),
    requiresConfirmation: acceptedMail.has(target),
    retryAfter: null,
    lastAttempt: acceptedMail.has(target)
      ? { outcome: "ACCEPTED", attemptedAt: time }
      : null,
  });
  const memberRoles = ["USER"];
  let selected = {
    key: "starter-catalog",
    audience: "SELECTED",
    revision: 5,
    enabledAt: null,
    targetIds: [9],
  };
  const writes: { path: string; body: unknown }[] = [];
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (method !== "GET" && path.startsWith("/api/admin/")) {
      const body = route.request().postDataJSON();
      writes.push({ path, body });
      if (path === "/api/admin/users/7/roles" && method === "POST") {
        expect(role).toBe("OWNER");
        expect(body).toEqual({ role: "ADMIN", granted: true });
        memberRoles.push("ADMIN");
        return route.fulfill({ json: { outcome: "COMPLETE" } });
      }
      if (
        path === "/api/admin/experience-beta/7/welcome" &&
        method === "POST"
      ) {
        expect(beta.targetIds).toContain(7);
        expect(body).toEqual({
          requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
          confirmDuplicate: acceptedMail.has(7),
        });
        acceptedMail.add(7);
        return route.fulfill({ json: mailStatus(7) });
      }
      if (path === "/api/admin/experience-beta" && method === "PATCH") {
        expect(body.revision).toBe(beta.revision);
        const gainedIds = (body.targetIds as number[]).filter(
          (id) => !beta.targetIds.includes(id),
        );
        const gained = gainedIds.length;
        if (body.sendNotification === true)
          gainedIds.forEach((id) => acceptedMail.add(id));
        beta = { revision: beta.revision + 1, targetIds: body.targetIds };
        return route.fulfill({
          json:
            body.sendNotification === true
              ? {
                  ...beta,
                  notification: { sent: gained, failed: 0, skipped: 0 },
                }
              : beta,
        });
      }
      if (
        path === "/api/admin/experience-flags/starter-catalog" &&
        method === "PATCH"
      ) {
        expect(body.revision).toBe(selected.revision);
        expect(body.audience).toBe("SELECTED");
        selected = {
          ...selected,
          revision: selected.revision + 1,
          targetIds: body.targetIds,
        };
        return route.fulfill({ json: selected });
      }
      return route.fulfill({ status: 403, json: {} });
    }
    if (path === "/api/session")
      return route.fulfill({
        json: { email: "actor@example.org", avatar: null },
      });
    if (path === "/api/auth/permissions")
      return route.fulfill({
        json: {
          roles: ["USER", role],
          adminConsole: true,
          adminUsers: true,
          adminExperienceFlags: true,
          adminExperienceTargets: targeting,
          adminRoles: role === "OWNER",
          adminOperations: false,
        },
      });
    if (path === "/api/admin/users")
      return route.fulfill({
        json: {
          users: [
            {
              accountId: 7,
              email: "member@example.org",
              enabled: true,
              roles: [...memberRoles],
            },
            {
              accountId: 9,
              email: "other@example.org",
              enabled: false,
              roles: ["USER"],
            },
          ],
          truncated: false,
        },
      });
    if (/^\/api\/admin\/experience-beta\/\d+\/welcome$/.test(path)) {
      return route.fulfill({ json: mailStatus(Number(path.split("/")[4])) });
    }
    if (path === "/api/admin/experience-beta")
      return route.fulfill({ json: beta });
    if (path === "/api/admin/experience-flags")
      return route.fulfill({
        json: [
          targeting
            ? selected
            : {
                key: selected.key,
                audience: selected.audience,
                revision: selected.revision,
                enabledAt: selected.enabledAt,
              },
          {
            key: "pantry-quick-start",
            audience: "ALL",
            revision: 1,
            enabledAt: null,
          },
          {
            key: "preference-wizard",
            audience: "BETA",
            revision: 2,
            enabledAt: null,
          },
        ],
      });
    return route.fulfill({ json: [] });
  });
  await page.goto("/admin");
  if (role === "OWNER") {
    await page.getByRole("button", { name: "Browse accounts" }).click();
  } else {
    const directory = page.getByRole("region", { name: "Users", exact: true });
    await directory.getByLabel("Search accounts by email").fill("example.org");
    await directory
      .getByRole("button", { name: "Search", exact: true })
      .click();
  }
  await page
    .getByLabel("Account details for member@example.org", { exact: true })
    .click();
  return { writes };
}

for (const role of ["OWNER", "ADMIN"] as const) {
  test(`${role} can manage individual feature access without changing roles or other members`, async ({
    page,
  }) => {
    const { writes } = await openDirectory(page, role);
    const panel = page.getByRole("region", {
      name: "Feature access",
      exact: true,
    });
    await expect(panel).toBeVisible();
    await expect(
      panel.getByRole("button", { name: "Make beta tester" }),
    ).toBeVisible();
    expect(writes).toEqual([]);
    await expect(
      panel.getByRole("button", {
        name: "Grant access to Starter recipe catalogue",
      }),
    ).toBeVisible();
    await expect(
      panel.getByText("Quick pantry start", { exact: true }),
    ).toHaveCount(0);
    await expect(
      panel.getByText("Cooking preference wizard", { exact: true }),
    ).toHaveCount(0);
    if (role === "ADMIN")
      await expect(
        page.getByRole("region", { name: "Client roles", exact: true }),
      ).toHaveCount(0);

    const welcome = panel.getByRole("checkbox", {
      name: "Send beta welcome email",
      exact: true,
    });
    const accepted = panel.getByText(
      "Beta membership saved. The welcome email was accepted by the mail service. Inbox delivery is not confirmed.",
      { exact: true },
    );
    await expect(welcome).toBeChecked();
    await panel.getByRole("button", { name: "Make beta tester" }).click();
    await expect(accepted).toBeVisible();
    await expect(welcome).toHaveCount(0);
    await panel.getByRole("button", { name: "Remove beta tester" }).click();
    await expect(accepted).toHaveCount(0);
    await expect(
      panel.getByRole("button", { name: "Make beta tester" }),
    ).toBeVisible();
    await panel
      .getByRole("button", { name: "Grant access to Starter recipe catalogue" })
      .click();
    await panel
      .getByRole("button", {
        name: "Remove access to Starter recipe catalogue",
      })
      .click();
    await expect(
      panel.getByRole("button", {
        name: "Grant access to Starter recipe catalogue",
      }),
    ).toBeVisible();

    expect(writes).toEqual([
      {
        path: "/api/admin/experience-beta",
        body: { revision: 3, targetIds: [7, 9], sendNotification: true },
      },
      {
        path: "/api/admin/experience-beta",
        body: { revision: 4, targetIds: [9] },
      },
      {
        path: "/api/admin/experience-flags/starter-catalog",
        body: { audience: "SELECTED", revision: 5, targetIds: [7, 9] },
      },
      {
        path: "/api/admin/experience-flags/starter-catalog",
        body: { audience: "SELECTED", revision: 6, targetIds: [9] },
      },
    ]);
    await page
      .getByLabel("Account details for other@example.org", { exact: true })
      .click();
    await expect(
      panel.getByRole("button", { name: "Remove beta tester" }),
    ).toBeEnabled();
    await expect(
      panel.getByRole("button", {
        name: "Remove access to Starter recipe catalogue",
      }),
    ).toBeEnabled();
    expect(writes).toHaveLength(4);
  });
}

test("mobile welcome status survives refresh and resends only with explicit duplicate confirmation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const { writes } = await openDirectory(page, "OWNER");
  const panel = page.getByRole("region", {
    name: "Feature access",
    exact: true,
  });
  await panel.getByRole("button", { name: "Make beta tester" }).click();
  await expect(
    panel.getByText("Accepted by SMTP — inbox delivery not confirmed", {
      exact: false,
    }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Refresh email status" }).click();
  await expect(
    panel.getByText("Accepted by SMTP — inbox delivery not confirmed", {
      exact: false,
    }),
  ).toBeVisible();
  const resend = panel.getByRole("button", { name: "Send again", exact: true });
  await expect(resend).toBeDisabled();
  await panel
    .getByRole("checkbox", {
      name: "I understand a previous email may still arrive.",
    })
    .check();
  await expect(resend).toBeEnabled();
  await resend.click();
  await expect(resend).toBeDisabled();
  expect(writes).toEqual([
    {
      path: "/api/admin/experience-beta",
      body: { revision: 3, targetIds: [7, 9], sendNotification: true },
    },
    {
      path: "/api/admin/experience-beta/7/welcome",
      body: { requestId: expect.any(String), confirmDuplicate: true },
    },
  ]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("individual feature controls require the targeted-management grant", async ({
  page,
}) => {
  const { writes } = await openDirectory(page, "ADMIN", false);
  await expect(
    page.getByRole("region", { name: "Feature access", exact: true }),
  ).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("losing connectivity hides previously loaded individual feature controls", async ({
  page,
  context,
}) => {
  const { writes } = await openDirectory(page, "OWNER");
  const panel = page.getByRole("region", {
    name: "Feature access",
    exact: true,
  });
  await expect(
    panel.getByRole("button", { name: "Make beta tester" }),
  ).toBeVisible();
  await context.setOffline(true);
  await expect(panel).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("owner promotes a linked user and sees the verified role, independently of beta membership", async ({
  page,
}) => {
  const { writes } = await openDirectory(page, "OWNER");
  const roles = page.getByRole("region", { name: "Client roles", exact: true });
  const access = page.getByRole("region", {
    name: "Feature access",
    exact: true,
  });
  await expect(
    roles.getByRole("button", { name: "Grant Administrator" }),
  ).toBeVisible();
  await roles.getByRole("button", { name: "Grant Administrator" }).click();
  expect(writes).toEqual([]);
  await roles.getByRole("button", { name: "Apply role change" }).click();
  await expect(
    roles.getByRole("button", { name: "Revoke Administrator" }),
  ).toBeVisible();
  await expect(
    access.getByRole("button", { name: "Make beta tester" }),
  ).toBeVisible();
  expect(writes).toEqual([
    {
      path: "/api/admin/users/7/roles",
      body: { role: "ADMIN", granted: true },
    },
  ]);
});

test("desktop workspace shows only the active administration section", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { writes } = await openDirectory(page, "OWNER");
  const nav = page.getByRole("navigation", { name: "Administration sections" });
  const users = page.getByRole("region", { name: "Users", exact: true });
  const audit = page.getByRole("region", { name: "Audit log", exact: true });
  await expect(users).toBeVisible();
  await expect(audit).toBeHidden();
  await nav.getByRole("link", { name: "Audit log", exact: true }).click();
  await expect(audit).toBeVisible();
  await expect(users).toBeHidden();
  await expect(
    nav.getByRole("link", { name: "Audit log", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Users", exact: true }).click();
  await expect(users).toBeVisible();
  await expect(audit).toBeHidden();
  expect(writes).toEqual([]);
});
