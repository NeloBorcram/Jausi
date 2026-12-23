import { describe, expect, it } from "vitest";
import { formatDateTime } from ".";

// Date and time as the UI shows them, e.g. in the offline "As of {time}".

describe("date and time format", () => {
  const date = new Date(Date.UTC(2026, 11, 11, 1, 11));

  it("is unambiguous in English: 11 Dec 2026, 01:11", () => {
    expect(formatDateTime(date, "en", "UTC")).toBe("11 Dec 2026, 01:11");
  });

  it("uses 24-h time in English in the afternoon as well", () => {
    expect(
      formatDateTime(new Date(Date.UTC(2026, 0, 3, 13, 5)), "en", "UTC"),
    ).toBe("3 Jan 2026, 13:05");
  });

  it("stays unchanged in German", () => {
    expect(formatDateTime(date, "de", "UTC")).toBe("11.12.2026, 01:11");
  });
});
