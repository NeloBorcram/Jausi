import { describe, expect, it } from "vitest";
import { alertText } from "./index";

// A failed change gets a message; a failed load is covered by the offline badge (US-30).

describe("alertText", () => {
  it("says nothing without a failure", () => {
    expect(alertText(null, "save")).toBeNull();
    expect(alertText(undefined, "save")).toBeNull();
  });

  it("names the action when a change could not be sent offline", () => {
    expect(alertText({ kind: "offline" }, "save")).toBe(
      "Nicht gespeichert – offline.",
    );
    expect(alertText({ kind: "offline" }, "delete")).toBe(
      "Nicht gelöscht – offline.",
    );
  });

  it("says nothing for an offline load, the badge says it", () => {
    expect(alertText({ kind: "offline" })).toBeNull();
  });
});
