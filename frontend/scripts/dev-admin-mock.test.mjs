import { describe, expect, it } from "vitest";
import { adminMockResponse } from "./dev-admin-mock.mjs";

describe("read-only mock admin preview", () => {
  it("returns only synthetic session and permissions", () => {
    expect(adminMockResponse("GET", "/api/session").body.email).toMatch(
      /\.invalid$/,
    );
    expect(
      adminMockResponse("GET", "/api/auth/permissions").body,
    ).toMatchObject({
      roles: ["USER", "ADMIN"],
      adminConsole: true,
      adminUsers: true,
    });
    expect(adminMockResponse("GET", "/api/auth/options").body.enabled).toBe(
      false,
    );
  });
  it("filters synthetic directory results only", () => {
    const result = adminMockResponse("GET", "/api/admin/users?q=example");
    expect(result.status).toBe(200);
    expect(result.body.users.length).toBeGreaterThan(0);
    expect(
      result.body.users.every((user) => user.email.endsWith(".invalid")),
    ).toBe(true);
    expect(
      adminMockResponse("GET", "/api/admin/users?q=notpresent").body.users,
    ).toEqual([]);
    expect(adminMockResponse("GET", "/api/admin/users?q=x").status).toBe(400);
    expect(adminMockResponse("POST", "/api/admin/users").status).toBe(403);
    expect(adminMockResponse("GET", "/api/pantry")).toBeNull();
  });
});
