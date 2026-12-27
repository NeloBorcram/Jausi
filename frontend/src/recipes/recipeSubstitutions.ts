import type { Ingredient } from "../components/useIngredientSuggestions";
import type { Recipe } from "./types";
import { MAX_NAME_LENGTH, type RecipeDraft } from "./useRecipeForm";

export type SubstitutionMode = "vegetarian" | "plant";
type RecipeLine = Recipe["ingredients"][number];
type SuggestionRule = { id: number; keepQuantity: boolean };
type Rule = { plantOnly: boolean; options: SuggestionRule[] };
export type SubstitutionOption = SuggestionRule & { name: string };
export type SubstitutionRow = {
  source: RecipeLine;
  options: SubstitutionOption[];
};
export type SubstitutionChoices = Record<number, number>;
const similar = (id: number): SuggestionRule => ({ id, keepQuantity: true });
const review = (id: number): SuggestionRule => ({ id, keepQuantity: false });
const rule = (plantOnly: boolean, ...options: SuggestionRule[]): Rule => ({
  plantOnly,
  options,
});

/** Curated cooking ideas, not nutrition/allergen classifications or equivalence claims.
 * IDs are stable data/seed/ingredients.csv identifiers, never derived from translated names.
 * keepQuantity means only "copy the existing text for review", never an exact conversion. */
export const SUBSTITUTION_RULES: ReadonlyMap<number, Rule> = new Map([
  [97, rule(false, similar(238), review(160), review(239))], // mince
  [91, rule(false, review(240), review(241))], // beef
  [92, rule(false, review(240), review(242))], // pork
  [93, rule(false, review(240), review(241))], // veal
  [94, rule(false, review(240), review(241))], // lamb
  [95, rule(false, review(165), review(241), review(240))], // chicken
  [96, rule(false, review(165), review(240))], // turkey
  [98, rule(false, review(242))], // bacon
  [99, rule(false, review(242), review(240))], // ham
  [182, rule(false, similar(181))], // stock
  [142, rule(false, review(244))], // gelatin
  [72, rule(true, similar(228), similar(229), similar(230))], // milk/plant drinks
  [73, rule(true, similar(234))], // butter
  [74, rule(true, similar(235), review(231), review(232))], // whipping/cooking creams
  [75, rule(true, review(233), review(231))], // sour cream
  [76, rule(true, review(231), review(232))], // crème fraîche
  [78, rule(true, similar(233))], // yogurt
  [83, rule(true, review(237))], // mozzarella
  [84, rule(true, review(237), review(243))], // Parmesan / nutritional yeast
  [85, rule(true, review(237))], // feta
  [86, rule(true, review(237))], // Emmental
  [87, rule(true, review(237))], // Gouda
  [88, rule(true, review(237))], // mountain cheese
  [135, rule(true, similar(136))], // honey
  [174, rule(true, similar(236))], // mayonnaise
]);

/** Context-sensitive items cannot be automatically replaced, and may vary by product.
 * A known animal product remaining in the recipe never receives a dietary label. */
const VEGETARIAN_REVIEW = new Set([
  83, 84, 85, 86, 87, 88, 100, 101, 102, 103, 104, 105, 106, 107, 176, 184, 185,
  218, 227,
]);
const PLANT_REVIEW = new Set([
  ...VEGETARIAN_REVIEW,
  71,
  77,
  79,
  80,
  81,
  82,
  89,
  110,
  111,
  122,
  123,
  124,
  125,
  126,
  127,
  128,
  129,
  144,
  145,
  252,
  253,
  254,
  255,
]);

function applicable(
  rule: Rule | undefined,
  mode: SubstitutionMode,
): rule is Rule {
  return !!rule && (!rule.plantOnly || mode === "plant");
}

export function substitutionsFor(
  recipe: Recipe,
  mode: SubstitutionMode,
  catalog: readonly Ingredient[],
): SubstitutionRow[] {
  const names = new Map(catalog.map(({ id, name }) => [id, name]));
  return recipe.ingredients.flatMap((source) => {
    const rule = SUBSTITUTION_RULES.get(source.ingredientId);
    if (!applicable(rule, mode)) return [];
    const options = rule.options.flatMap((option) => {
      const name = names.get(option.id);
      return name ? [{ ...option, name }] : [];
    });
    return options.length ? [{ source: { ...source }, options }] : [];
  });
}

export function reviewIngredients(
  recipe: Recipe,
  mode: SubstitutionMode,
): RecipeLine[] {
  const review = mode === "plant" ? PLANT_REVIEW : VEGETARIAN_REVIEW;
  return recipe.ingredients.filter(
    (row) =>
      review.has(row.ingredientId) &&
      !applicable(SUBSTITUTION_RULES.get(row.ingredientId), mode),
  );
}

/** Choose the first usable suggestion for each source, without inventing duplicate
 * quantities. The user may replace, keep or change each choice before drafting. */
export function suggestedSelections(
  recipe: Recipe,
  rows: SubstitutionRow[],
): SubstitutionChoices {
  const used = new Set(recipe.ingredients.map((row) => row.ingredientId));
  const selected: SubstitutionChoices = {};
  for (const row of rows) {
    const option = row.options.find((option) => !used.has(option.id));
    if (!option) continue;
    selected[row.source.ingredientId] = option.id;
    used.add(option.id);
  }
  return selected;
}

type DraftResult =
  | { ok: true; draft: RecipeDraft }
  | { ok: false; error: "invalid" | "duplicate" };

export function buildVariantDraft(
  recipe: Recipe,
  mode: SubstitutionMode,
  selections: SubstitutionChoices,
  catalog: readonly Ingredient[],
  suffix: string,
): DraftResult {
  const rows = new Map(
    substitutionsFor(recipe, mode, catalog).map((row) => [
      row.source.ingredientId,
      row.options,
    ]),
  );
  const chosen = new Map<number, SubstitutionOption>();
  for (const [source, target] of Object.entries(selections)) {
    if (target === 0) continue;
    const sourceId = Number(source);
    const option = rows.get(sourceId)?.find((row) => row.id === target);
    if (!option) return { ok: false, error: "invalid" };
    chosen.set(sourceId, option);
  }
  const lines = recipe.ingredients.map((row) => {
    const target = chosen.get(row.ingredientId);
    return {
      ingredientId: target?.id ?? row.ingredientId,
      name: target?.name ?? row.name,
      quantity: target && !target.keepQuantity ? "" : (row.quantity ?? ""),
    };
  });
  if (new Set(lines.map((row) => row.ingredientId)).size !== lines.length)
    return { ok: false, error: "duplicate" };
  const name =
    recipe.name
      .slice(0, MAX_NAME_LENGTH - suffix.length)
      .replace(/[\uD800-\uDBFF]$/, "")
      .trimEnd() + suffix;
  return {
    ok: true,
    draft: {
      name,
      instructions: recipe.instructions, // deliberately not rewritten or claimed suitable
      servings: recipe.servings,
      minutes: recipe.preparationMinutes,
      ingredients: lines,
    },
  };
}
