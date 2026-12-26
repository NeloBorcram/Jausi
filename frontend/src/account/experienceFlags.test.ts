import { describe, expect, it } from "vitest";
import {
  canManageExperienceFlags,
  parseExperienceFlags,
} from "./experienceFlags";

const initial = {
  key: "preference-wizard",
  audience: "NONE",
  revision: 0,
  enabledAt: null,
};
const activatedAt = "2026-12-24T12:00:00Z";
const enabled = {
  ...initial,
  audience: "NEW",
  revision: 1,
  enabledAt: activatedAt,
};

describe("strict current experience-flag response", () => {
  it("accepts an empty registry or one valid registered flag", () => {
    expect(parseExperienceFlags([])).toEqual([]);
    expect(parseExperienceFlags([initial])).toEqual([initial]);
    expect(parseExperienceFlags([{ ...initial, revision: 3 }])).toEqual([
      { ...initial, revision: 3 },
    ]);
    expect(parseExperienceFlags([enabled])).toEqual([enabled]);
    const all = { ...enabled, audience: "ALL", revision: 2 };
    expect(parseExperienceFlags([all])).toEqual([all]);
    const fractional = { ...enabled, enabledAt: "2026-12-24T12:00:00.123Z" };
    expect(parseExperienceFlags([fractional])).toEqual([fractional]);
  });

  it.each([
    null,
    {},
    { flags: [initial] },
    [null],
    [initial, enabled],
    [{ ...initial, key: "unknown" }],
    [{ ...initial, key: "PREFERENCE-WIZARD" }],
    [{ ...initial, extra: true }],
    [{ ...initial, audience: "all" }],
    [{ ...initial, audience: "COHORT" }],
    [{ ...initial, revision: -1 }],
    [{ ...initial, revision: 0.5 }],
    [{ ...initial, revision: Number.MAX_SAFE_INTEGER + 1 }],
    [{ ...initial, revision: Number.NaN }],
    [{ ...initial, revision: "1" }],
    [{ ...initial, enabledAt: undefined }],
    [{ key: "preference-wizard", audience: "NONE", enabledAt: null }],
    [{ ...initial, enabledAt: 0 }],
    [{ ...enabled, enabledAt: null }],
    [{ ...enabled, enabledAt: "2026-12-24" }],
    [{ ...enabled, enabledAt: "2026-12-24T12:00:00" }],
    [{ ...enabled, enabledAt: "2026-02-30T12:00:00Z" }],
    [{ ...enabled, enabledAt: "2026-12-24T25:00:00Z" }],
    [{ ...enabled, enabledAt: " 2026-12-24T12:00:00Z" }],
  ])("fails closed for malformed registry %j", (data) => {
    expect(parseExperienceFlags(data)).toBeNull();
  });
});

describe("experience controls affordance is narrower than console access", () => {
  it.each(["OWNER", "ADMIN"])("accepts effective USER + %s", (role) => {
    expect(
      canManageExperienceFlags({ adminConsole: true, roles: ["USER", role] }),
    ).toBe(true);
  });

  it.each([
    null,
    {},
    { roles: ["USER", "OWNER"] },
    { adminConsole: false, roles: ["USER", "ADMIN"] },
    { adminConsole: "true", roles: ["USER", "OWNER"] },
    { adminConsole: true, roles: "USER,ADMIN" },
    { adminConsole: true, roles: ["OWNER"] },
    { adminConsole: true, roles: ["USER"] },
    { adminConsole: true, roles: ["USER", "DEV"] },
    { adminConsole: true, roles: ["USER", "MODERATOR"] },
    { adminConsole: true, roles: ["USER", "DEV", "MODERATOR"] },
    { adminConsole: true, roles: ["USER", "ADMIN", "UNKNOWN"] },
    { adminConsole: true, roles: ["USER", "ADMIN", 12] },
    { adminConsole: true, roles: ["USER", "owner"] },
  ])("rejects malformed or insufficient current permissions %j", (data) => {
    expect(canManageExperienceFlags(data)).toBe(false);
  });
});

describe("multiple registered experience paths", () => {
  it("accepts each unique registered optional path, with its own revision", () => {
    const keys = [
      "preference-wizard",
      "starter-catalog",
      "starter-variants",
      "starter-pantry-matching",
      "pantry-quick-start",
    ];
    const flags = keys.map((key, revision) => ({ ...initial, key, revision }));
    expect(parseExperienceFlags(flags)).toEqual(flags);
    expect(parseExperienceFlags([...flags, flags[1]])).toBeNull();
    expect(
      parseExperienceFlags([{ ...initial, key: "operations" }]),
    ).toBeNull();
  });
});
