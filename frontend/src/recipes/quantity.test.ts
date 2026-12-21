import { describe, expect, it } from "vitest";
import { joinQuantity, splitQuantity } from "./quantity";

// #241 step 2: the API stores one free text per ingredient (quantity, max 50 characters).
// The edit row has an amount field and a unit field; they map to that text as
// "<amount> <unit>". The amount is the leading number (also 1,5 / 1.5 / 1/2 / 2-3 / 1 1/2),
// everything after it is the unit; other text is the amount.

describe("splitQuantity", () => {
  it.each([
    ["200 g", "200", "g"],
    ["2 Stück", "2", "Stück"],
    ["1,5 l", "1,5", "l"],
    ["1.5 l", "1.5", "l"],
    ["1/2 TL", "1/2", "TL"],
    ["1 1/2 EL", "1 1/2", "EL"],
    ["2-3 EL", "2-3", "EL"],
    ["200g", "200", "g"],
    ["  3   Stk.  ", "3", "Stk."],
    ["250", "250", ""],
  ])("%j -> amount %j, unit %j", (text, amount, unit) => {
    expect(splitQuantity(text)).toEqual({ amount, unit });
  });

  it("text without a leading number goes completely into the amount field", () => {
    expect(splitQuantity("etwas")).toEqual({ amount: "etwas", unit: "" });
    expect(splitQuantity("etwas Salz")).toEqual({
      amount: "etwas Salz",
      unit: "",
    });
    expect(splitQuantity("nach Geschmack")).toEqual({
      amount: "nach Geschmack",
      unit: "",
    });
  });

  it("a unicode fraction is the amount", () => {
    expect(splitQuantity("½ TL")).toEqual({ amount: "½", unit: "TL" });
  });

  it("null and blank give two empty fields", () => {
    expect(splitQuantity(null)).toEqual({ amount: "", unit: "" });
    expect(splitQuantity("   ")).toEqual({ amount: "", unit: "" });
  });
});

describe("joinQuantity", () => {
  it("joins amount and unit with one space", () => {
    expect(joinQuantity("200", "g")).toBe("200 g");
    expect(joinQuantity(" 200 ", " g ")).toBe("200 g");
  });

  it("one part alone stays as it is", () => {
    expect(joinQuantity("250", "")).toBe("250");
    expect(joinQuantity("etwas", "")).toBe("etwas");
    expect(joinQuantity("", "Messerspitze")).toBe("Messerspitze");
  });

  it("both empty means no quantity (null)", () => {
    expect(joinQuantity("", "")).toBeNull();
    expect(joinQuantity("  ", " ")).toBeNull();
  });
});

describe("round trip", () => {
  it.each(["200 g", "1,5 l", "1/2 TL", "1 1/2 EL", "2-3 EL", "etwas", "250"])(
    "%j survives split and join",
    (text) => {
      const { amount, unit } = splitQuantity(text);
      expect(joinQuantity(amount, unit)).toBe(text);
    },
  );

  it("normalises spacing", () => {
    const { amount, unit } = splitQuantity("200g");
    expect(joinQuantity(amount, unit)).toBe("200 g");
  });
});
