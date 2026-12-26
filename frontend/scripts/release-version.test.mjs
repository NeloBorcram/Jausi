import { describe, expect, it } from "vitest";
import { releaseMetadata } from "./release-version.mjs";

const sha = "abcdef1234567890abcdef1234567890abcdef12";

describe("build-time release metadata", () => {
  it("includes the canonical version and exactly eight characters of an exact CI SHA", () => {
    expect(releaseMetadata("0.2.0", sha)).toEqual({
      version: "0.2.0",
      revision: "abcdef12",
    });
    expect(releaseMetadata("1.0.0", "f".repeat(40))).toEqual({
      version: "1.0.0",
      revision: "ffffffff",
    });
  });

  it.each([
    undefined,
    "",
    "abcdef12",
    "A".repeat(40),
    "g".repeat(40),
    sha + " ",
  ])(
    "does not claim a CI revision for an absent or malformed SHA (%s)",
    (value) => {
      expect(releaseMetadata("0.2.0", value)).toEqual({
        version: "0.2.0",
        revision: null,
      });
    },
  );

  it.each(["", "v0.2.0", "0.2", "0.02.0", "0.2.0-SNAPSHOT", "0.2.0+build"])(
    "rejects a noncanonical release version (%s)",
    (version) => {
      expect(() => releaseMetadata(version, sha)).toThrow();
    },
  );
});
