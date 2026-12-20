import { describe, expect, it } from "vitest";
import { legalText, splitLegal } from ".";

describe("splitLegal", () => {
  it("returns the Stand date, the lead-in and one entry per ## heading", () => {
    const doc = splitLegal(
      "Stand: 03.12.2026\n\n**Hinweis**\n\n## Eins\n\nText 1\n\n- a\n\n## **Zwei**\n\nText 2",
    );
    expect(doc.stand).toBe("03.12.2026");
    expect(doc.preamble).toBe("**Hinweis**");
    expect(doc.sections).toEqual([
      { title: "Eins", markdown: "Text 1\n\n- a" },
      { title: "Zwei", markdown: "Text 2" },
    ]);
  });

  it("understands the English Stand line and keeps a later one in its section", () => {
    const doc = splitLegal("As of: 1 May\n\n## A\n\nStand: later");
    expect(doc.stand).toBe("1 May");
    expect(doc.sections[0]!.markdown).toBe("Stand: later");
  });

  it("has no date for text without a Stand line", () => {
    expect(splitLegal("Intro\n\n## A").stand).toBeNull();
    expect(splitLegal("").sections).toEqual([]);
  });

  it.each(["privacy", "imprint"] as const)(
    "splits the real %s text into the same sections in both languages",
    (kind) => {
      const de = splitLegal(legalText(kind, "de"));
      const en = splitLegal(legalText(kind, "en"));
      expect(de.sections.length).toBeGreaterThan(3);
      expect(en.sections).toHaveLength(de.sections.length);
    },
  );
});
