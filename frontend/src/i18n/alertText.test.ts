import { describe, expect, it } from "vitest";
import { alertText } from "./index";

// A failed change gets a message; a failed load is covered by the offline badge (US-30).

describe("alertText", () => {
  it("says nothing without a failure", () => {
    expect(alertText(null, "save")).toBeNull();
    expect(alertText(undefined, "save")).toBeNull();
  });

  it.each([
    ["save", "Nicht gespeichert – offline."],
    ["add", "Nicht hinzugefügt – offline."],
    ["delete", "Nicht gelöscht – offline."],
    ["restore", "Nicht wiederhergestellt – offline."],
    ["change", "Nicht geändert – offline."],
    ["login", "Nicht angemeldet – offline."],
    ["register", "Konto nicht angelegt – offline."],
  ] as const)(
    "names the action when a change could not be sent offline: %s",
    (action, text) => {
      expect(alertText({ kind: "offline" }, action)).toBe(text);
    },
  );

  it("says nothing for an offline load, the badge says it", () => {
    expect(alertText({ kind: "offline" })).toBeNull();
  });
});
