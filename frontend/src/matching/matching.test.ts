import { describe, expect, it } from "vitest";
import { computeMatching, type MatchingResult } from "./matching";
import { loadTestCases, type TestCase } from "./testCases";

const testCases = loadTestCases();

/** Brings a result into a readable, order-independent form (names instead of IDs). */
function readable(results: MatchingResult[], testCase: TestCase) {
  return results
    .map((r) => ({
      name: r.name,
      missingCount: r.missingCount,
      missingIngredients: r.missingIngredientIds
        .map((id) => testCase.ingredientName.get(id) ?? `unknown ID ${id}`)
        .sort((a, b) => a.localeCompare(b, "de")),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

function expectedReadable(testCase: TestCase) {
  return testCase.expected
    .map((e) => ({
      name: e.name,
      missingCount: e.missingIngredients.length,
      missingIngredients: [...e.missingIngredients].sort((a, b) =>
        a.localeCompare(b, "de"),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

describe("test cases from matching-cases.csv", () => {
  it("contains all 13 cases", () => {
    expect(testCases.map((c) => c.id)).toEqual(
      Array.from(
        { length: 13 },
        (_, i) => `M${String(i + 1).padStart(2, "0")}`,
      ),
    );
  });
});

describe("computeMatching – cases from matching-cases.csv (US-09, NFR-05)", () => {
  it.each(
    testCases
      .filter((c) => !c.onlyFullyMatching)
      .map((c) => [`${c.id}: ${c.description} (${c.reference})`, c] as const),
  )("%s", (_title, testCase) => {
    const results = computeMatching(testCase.recipes, testCase.pantry);

    expect(readable(results, testCase)).toEqual(expectedReadable(testCase));
    for (const r of results) {
      expect(r.missingCount).toBe(r.missingIngredientIds.length);
      const recipe = testCase.recipes.find((rec) => rec.name === r.name);
      expect(r.recipeId).toBe(recipe?.recipeId);
    }
  });
});

describe('computeMatching – cases for the filter "only fully matching" from matching-cases.csv (US-08)', () => {
  it.each(
    testCases
      .filter((c) => c.onlyFullyMatching)
      .map((c) => [`${c.id}: ${c.description} (${c.reference})`, c] as const),
  )("%s", (_title, testCase) => {
    // The app filters on missingCount === 0 (useMatching.ts).
    const results = computeMatching(testCase.recipes, testCase.pantry).filter(
      (r) => r.missingCount === 0,
    );

    expect(readable(results, testCase)).toEqual(expectedReadable(testCase));
  });
});

describe("computeMatching – edge cases from the requirements", () => {
  it("US-09/business rules: a duplicate ingredient ID in a recipe counts as missing only once", () => {
    const results = computeMatching(
      [{ recipeId: 1, name: "Eierreis", ingredientIds: [1, 2, 2] }],
      new Set([1]),
    );
    expect(results).toEqual([
      {
        recipeId: 1,
        name: "Eierreis",
        missingCount: 1,
        missingIngredientIds: [2],
      },
    ]);
  });

  it("NFR-05/ADR-0005 pure function: inputs stay unchanged", () => {
    const recipes = [{ recipeId: 1, name: "Eierreis", ingredientIds: [1, 2] }];
    const pantry = new Set([1]);
    computeMatching(recipes, pantry);
    expect(recipes).toEqual([
      { recipeId: 1, name: "Eierreis", ingredientIds: [1, 2] },
    ]);
    expect([...pantry]).toEqual([1]);
  });
});
