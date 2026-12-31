import { describe, expect, it } from "vitest";
import { helpAudience } from "./helpAudience";

const grant = (role: string) => ({
  adminConsole: true,
  roles: ["USER", role],
});

describe("help audience", () => {
  it("only shows general help when the session or permission response is not verified", () => {
    expect(helpAudience("signedOut", false, grant("OWNER"))).toEqual([]);
    expect(helpAudience("unknown", false, grant("ADMIN"))).toEqual([]);
    expect(helpAudience("signedIn", true, grant("OWNER"))).toEqual([]);
    expect(helpAudience("signedIn", false, null)).toEqual([]);
    expect(
      helpAudience("signedIn", false, { roles: ["USER", "OWNER"] }),
    ).toEqual([]);
  });

  it("shows moderators only their help, never the administrator guide", () => {
    expect(helpAudience("signedIn", false, grant("MODERATOR"))).toEqual([
      "moderator",
    ]);
    expect(helpAudience("signedIn", false, grant("DEV"))).toEqual([]);
  });

  it("shows administration topics only to current administrators or owners", () => {
    expect(helpAudience("signedIn", false, grant("ADMIN"))).toEqual(["admin"]);
    expect(helpAudience("signedIn", false, grant("OWNER"))).toEqual([
      "admin",
      "owner",
    ]);
    expect(
      helpAudience("signedIn", false, {
        adminConsole: true,
        roles: ["USER", "ADMIN", "MODERATOR"],
      }),
    ).toEqual(["moderator", "admin"]);
  });
});
