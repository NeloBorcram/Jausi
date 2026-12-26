import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block", locale: "en-US" });
test("desktop owner can browse linked users without an email filter", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/session")
      return route.fulfill({
        json: { email: "owner@example.org", avatar: null },
      });
    if (url.pathname === "/api/auth/permissions")
      return route.fulfill({
        json: {
          roles: ["USER", "OWNER"],
          adminConsole: true,
          adminUsers: true,
          adminOperations: true,
        },
      });
    if (url.pathname === "/api/admin/users") {
      expect(url.searchParams.has("q")).toBe(false);
      expect(url.searchParams.get("limit")).toBe("10");
      return route.fulfill({
        json: {
          users: [
            {
              accountId: 7,
              email: "member@example.org",
              enabled: true,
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
  const title = page.getByRole("heading", {
    name: "Administration",
    exact: true,
  });
  await expect(title).toBeVisible();
  expect(
    await title.evaluate(
      (e) => e.clientHeight / parseFloat(getComputedStyle(e).fontSize),
    ),
  ).toBeLessThan(2);
  await expect(
    page.getByRole("link", { name: "Features", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show first 10 accounts" }).click();
  await expect(
    page.getByRole("heading", { name: "member@example.org" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Features", exact: true }).click();
  await expect(
    page.getByText("Feature controls are not available in this environment.", {
      exact: false,
    }),
  ).toBeVisible();
});
