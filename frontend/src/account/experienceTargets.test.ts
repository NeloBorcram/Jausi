import { describe, expect, it } from "vitest";
import {
  canManageExperienceTargets,
  parseBetaRoster,
  parseExperienceFlags,
} from "./experienceFlags";

const selected = {
  key: "starter-catalog",
  audience: "SELECTED",
  revision: 1,
  enabledAt: "2026-12-26T12:00:00Z",
};

describe("strict targeted experience responses", () => {
  it("accepts explicitly empty, bounded selected audiences and an omitted gated list", () => {
    expect(parseExperienceFlags([selected])).toEqual([selected]);
    for (const targetIds of [[], [1, 23], [Number.MAX_SAFE_INTEGER]]) {
      const row = { ...selected, targetIds };
      expect(parseExperienceFlags([row])).toEqual([row]);
    }
    const beta = { ...selected, audience: "BETA" };
    expect(parseExperienceFlags([beta])).toEqual([beta]);
  });

  it.each([
    null,
    undefined,
    12,
    "12",
    {},
    [1, 1],
    [0],
    [-1],
    [1.5],
    ["12"],
    [Number.MAX_SAFE_INTEGER + 1],
    [NaN],
    [Infinity],
    [1, null],
    Array.from({ length: 101 }, (_, index) => index + 1),
  ])("rejects malformed or out-of-bounds selected targets: %j", (targetIds) => {
    expect(parseExperienceFlags([{ ...selected, targetIds }])).toBeNull();
  });

  it.each(["NONE", "NEW", "ALL", "BETA"])(
    "does not accept target IDs for a non-selected audience: %s",
    (audience) => {
      expect(
        parseExperienceFlags([{ ...selected, audience, targetIds: [1] }]),
      ).toBeNull();
    },
  );

  it("does not confuse beta tester status with an application role", () => {
    const beta = { ...selected, audience: "BETA", roles: ["OWNER"] };
    expect(parseExperienceFlags([beta])).toBeNull();
  });
});

describe("strict beta roster responses", () => {
  it("accepts the default empty roster and a later set of positive account IDs", () => {
    expect(parseBetaRoster({ revision: 0, targetIds: [] })).toEqual({
      revision: 0,
      targetIds: [],
    });
    const roster = { revision: 4, targetIds: [12, 14] };
    expect(parseBetaRoster(roster)).toEqual(roster);
  });

  it.each([
    null,
    [],
    {},
    { revision: 2 },
    { targetIds: [] },
    { revision: -1, targetIds: [] },
    { revision: "0", targetIds: [] },
    { revision: 0.1, targetIds: [] },
    { revision: Number.MAX_SAFE_INTEGER + 1, targetIds: [] },
    { revision: 0, targetIds: null },
    { revision: 0, targetIds: [12, 12] },
    { revision: 0, targetIds: [0] },
    { revision: 0, targetIds: [-12] },
    { revision: 0, targetIds: ["12"] },
    { revision: 0, targetIds: [1.25] },
    { revision: 0, targetIds: [Number.MAX_SAFE_INTEGER + 1] },
    {
      revision: 0,
      targetIds: Array.from({ length: 101 }, (_, index) => index + 1),
    },
    { revision: 0, targetIds: [], roles: ["OWNER"] },
  ])("rejects an invalid or unexpected privileged roster: %j", (data) => {
    expect(parseBetaRoster(data)).toBeNull();
  });
});

describe("target management is strictly narrower than the experience controls", () => {
  const grant = {
    adminConsole: true,
    adminUsers: true,
    adminExperienceFlags: true,
    adminExperienceTargets: true,
    roles: ["USER", "ADMIN"],
  };

  it.each(["ADMIN", "OWNER"])(
    "accepts the separate verified grants for USER + %s",
    (role) => {
      expect(
        canManageExperienceTargets({ ...grant, roles: ["USER", role] }),
      ).toBe(true);
    },
  );

  it.each([
    {},
    null,
    { ...grant, adminConsole: false },
    { ...grant, adminUsers: false },
    { ...grant, adminUsers: "true" },
    { ...grant, adminExperienceFlags: false },
    { ...grant, adminExperienceTargets: false },
    { ...grant, adminExperienceTargets: "true" },
    { ...grant, adminExperienceTargets: undefined },
    { ...grant, roles: ["USER", "DEV"] },
    { ...grant, roles: ["USER", "MODERATOR"] },
    { ...grant, roles: ["ADMIN"] },
    { ...grant, roles: ["USER", "BETA_TESTER"] },
  ])(
    "rejects a missing, invalid or insufficient targeted grant: %j",
    (data) => {
      expect(canManageExperienceTargets(data)).toBe(false);
    },
  );
});
