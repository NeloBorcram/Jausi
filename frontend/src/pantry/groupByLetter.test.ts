import { describe, expect, it } from "vitest";
import { groupByLetter } from "./groupByLetter";
import type { PantryItem } from "./usePantry";

// Pantry as a list A to Z (US-02): one group per first letter, without categories or quantities.

const items = (...names: string[]): PantryItem[] =>
  names.map((name, index) => ({ ingredientId: index + 1, name }));

/** Groups as [letter, names] pairs, so that order is part of every comparison. */
const grouped = (...names: string[]) =>
  groupByLetter(items(...names)).map((group) => [
    group.letter,
    group.items.map((item) => item.name),
  ]);

describe("groupByLetter", () => {
  it("returns no groups for an empty pantry", () => {
    expect(groupByLetter([])).toEqual([]);
  });

  it("groups by first letter and keeps the items unchanged", () => {
    const [butter, reis, rum] = items("Butter", "Reis", "Rum");

    expect(groupByLetter([butter!, reis!, rum!])).toEqual([
      { letter: "B", items: [butter] },
      { letter: "R", items: [reis, rum] },
    ]);
  });

  it.each([
    ["Äpfel", "A"],
    ["Öl", "O"],
    ["Überbackkäse", "U"],
    ["édamer", "E"],
    ["zimt", "Z"],
    ["A\u0308pfel", "A"], // decomposed umlaut
  ])("puts %s under %s", (name, letter) => {
    expect(grouped(name)).toEqual([[letter, [name]]]);
  });

  it.each(["7-Kräuter-Mischung", "(Bio) Ei", "Øllebrød"])(
    "puts %s, which does not start with A to Z, under #",
    (name) => {
      expect(grouped(name)).toEqual([["#", [name]]]);
    },
  );

  it("collects all names outside A to Z in one # group", () => {
    expect(grouped("1001 Nacht", "7-Kräuter-Mischung", "Butter")).toEqual([
      ["#", ["1001 Nacht", "7-Kräuter-Mischung"]],
      ["B", ["Butter"]],
    ]);
  });

  it("puts umlauts into the group of the base letter, in the incoming order", () => {
    expect(grouped("Öl", "Olivenöl", "Orange")).toEqual([
      ["O", ["Öl", "Olivenöl", "Orange"]],
    ]);
  });

  it("does not sort: groups follow first appearance, items the incoming order", () => {
    expect(grouped("Tomate", "Reis", "Rum", "Butter")).toEqual([
      ["T", ["Tomate"]],
      ["R", ["Reis", "Rum"]],
      ["B", ["Butter"]],
    ]);
  });

  it("lists each letter only once, even if its items are not adjacent", () => {
    expect(grouped("Apfel", "Butter", "Ananas")).toEqual([
      ["A", ["Apfel", "Ananas"]],
      ["B", ["Butter"]],
    ]);
  });

  it("does not change the given array", () => {
    const given = items("Tomate", "Butter");
    const before = structuredClone(given);

    groupByLetter(given);

    expect(given).toEqual(before);
  });
});
