import { describe, expect, it } from "vitest";
import * as i18nModule from ".";
import en from "./locales/en.json";

// UX polish of the English UI (check of PRs #192/#193).
// Contract for the implementation (exported from "."):
// - formatDateTime(date, locale, timeZone?): the date and time shown in the UI, e.g. the
//   offline "As of {time}". English: en-GB, day numeric, short month, year, 24-h time.
//   German stays as before (dd.MM.yyyy, HH:mm).
const api = i18nModule as unknown as {
  formatDateTime?: (
    date: Date,
    locale: "de" | "en",
    timeZone?: string,
  ) => string;
};

describe("English texts", () => {
  it("says Required. for a missing field", () => {
    expect(en.errors.reason.REQUIRED).toBe("Required.");
  });

  it("calls the recipe archive Recipes, like the navigation", () => {
    expect(en.pages.archive.title).toBe("Recipes");
    expect(en.nav.recipes).toBe(en.pages.archive.title);
  });
});

describe("date and time format", () => {
  const date = new Date(Date.UTC(2026, 11, 11, 1, 11));

  it("is unambiguous in English: 11 Dec 2026, 01:11", () => {
    expect(api.formatDateTime, "formatDateTime").toBeTypeOf("function");
    expect(api.formatDateTime!(date, "en", "UTC")).toBe("11 Dec 2026, 01:11");
  });

  it("uses 24-h time in English in the afternoon as well", () => {
    expect(
      api.formatDateTime!(new Date(Date.UTC(2026, 0, 3, 13, 5)), "en", "UTC"),
    ).toBe("3 Jan 2026, 13:05");
  });

  it("stays unchanged in German", () => {
    expect(api.formatDateTime, "formatDateTime").toBeTypeOf("function");
    expect(api.formatDateTime!(date, "de", "UTC")).toBe("11.12.2026, 01:11");
  });
});
