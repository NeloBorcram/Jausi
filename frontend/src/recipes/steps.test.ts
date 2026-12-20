import { describe, expect, it } from "vitest";
import { splitSteps } from "./steps";

// Issue #241: the preparation text is free text; every non-empty line is one numbered step.

describe("splitSteps", () => {
  it("makes one step per non-empty line", () => {
    expect(splitSteps("Eier trennen.\nEiklar schlagen.\nBacken.")).toEqual([
      "Eier trennen.",
      "Eiklar schlagen.",
      "Backen.",
    ]);
  });

  it("trims every line", () => {
    expect(splitSteps("  Mischen. \n\tBacken.\t")).toEqual([
      "Mischen.",
      "Backen.",
    ]);
  });

  it("skips empty and whitespace-only lines", () => {
    expect(splitSteps("\n\nMischen.\n   \n\nBacken.\n\n")).toEqual([
      "Mischen.",
      "Backen.",
    ]);
  });

  it("handles Windows and old Mac line endings", () => {
    expect(splitSteps("Mischen.\r\nBacken.\r\n\r\nServieren.")).toEqual([
      "Mischen.",
      "Backen.",
      "Servieren.",
    ]);
    expect(splitSteps("Mischen.\rBacken.")).toEqual(["Mischen.", "Backen."]);
  });

  it("keeps a single line as one step and does not number it itself", () => {
    expect(splitSteps("Kochen.")).toEqual(["Kochen."]);
  });

  it("returns no steps for empty or blank text", () => {
    expect(splitSteps("")).toEqual([]);
    expect(splitSteps(" \r\n \n")).toEqual([]);
  });

  it("keeps inner spaces of a line", () => {
    expect(splitSteps("2  Eier   trennen")).toEqual(["2  Eier   trennen"]);
  });
});
