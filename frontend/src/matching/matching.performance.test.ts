import { describe, expect, it } from "vitest";
import {
  computeMatching,
  filterFullyMatching,
  type MatchingRecipe,
} from "./matching";

/**
 * NFR-02: matching with the reference dataset takes at most one second.
 * Reference dataset (docs/requirements.md): the whole catalog (218 ingredients,
 * data/seed/ingredients.csv), 200 pantry items, 100 recipes with 20 ingredients each.
 * This measures the pure computation on the development machine, not the page on a test device.
 */
const CATALOG_SIZE = 218;
const PANTRY_SIZE = 200;
const RECIPE_COUNT = 100;
const INGREDIENTS_PER_RECIPE = 20;
const REPETITIONS = 50;
const LIMIT_MS = 1000;

/** Small seeded generator (mulberry32) so every run uses the same data. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Picks `count` distinct ids from 1..CATALOG_SIZE. */
function pickIds(random: () => number, count: number): number[] {
  const ids = Array.from({ length: CATALOG_SIZE }, (_, index) => index + 1);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, count);
}

function buildReferenceDataset(): {
  recipes: MatchingRecipe[];
  pantry: Set<number>;
} {
  const random = createRandom(20261203);
  const pantry = new Set(pickIds(random, PANTRY_SIZE));
  const recipes = Array.from({ length: RECIPE_COUNT }, (_, index) => ({
    recipeId: index + 1,
    name: `Rezept ${index + 1}`,
    ingredientIds: pickIds(random, INGREDIENTS_PER_RECIPE),
  }));
  return { recipes, pantry };
}

describe("NFR-02: matching performance with the reference dataset", () => {
  it("computes and filters 100 recipes against 200 pantry items within one second", () => {
    const { recipes, pantry } = buildReferenceDataset();
    expect(pantry.size).toBe(PANTRY_SIZE);
    expect(recipes).toHaveLength(RECIPE_COUNT);
    expect(
      recipes.every(
        (recipe) =>
          new Set(recipe.ingredientIds).size === INGREDIENTS_PER_RECIPE,
      ),
    ).toBe(true);

    // Warm-up run so JIT compilation does not count.
    filterFullyMatching(computeMatching(recipes, pantry));

    const durations: number[] = [];
    for (let run = 0; run < REPETITIONS; run++) {
      const start = performance.now();
      const results = computeMatching(recipes, pantry);
      const full = filterFullyMatching(results);
      durations.push(performance.now() - start);
      expect(results).toHaveLength(RECIPE_COUNT);
      expect(full.length).toBeLessThanOrEqual(RECIPE_COUNT);
    }

    durations.sort((a, b) => a - b);
    const median = durations[Math.floor(durations.length / 2)];
    const max = durations[durations.length - 1];
    console.info(
      `NFR-02 matching, ${RECIPE_COUNT} recipes x ${INGREDIENTS_PER_RECIPE} ingredients, ` +
        `${PANTRY_SIZE} pantry items, ${REPETITIONS} runs: median ${median.toFixed(3)} ms, max ${max.toFixed(3)} ms`,
    );
    expect(median).toBeLessThanOrEqual(LIMIT_MS);
  });
});
