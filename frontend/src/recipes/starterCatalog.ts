import de from "../i18n/starter-catalog/de.json" with { type: "json" };
import en from "../i18n/starter-catalog/en.json" with { type: "json" };
import { missingIngredientIds } from "../matching/matching";

type Diet = "vegetarian" | "vegan";
type StarterVariant = { id: string; name: string; diet: Diet };
type StarterRecipe = (typeof de.recipes)[number] & {
  diet: Diet | null;
  variants: StarterVariant[];
};

/** Manually curated from the listed ingredients only; recipe or packaging changes require review. */
const diets = new Map<string, Diet>([
  ["apple-oats", "vegan"],
  ["tomato-pasta", "vegetarian"],
  ["lentil-soup", "vegan"],
  ["spinach-omelette", "vegetarian"],
  ["chickpea-salad", "vegan"],
  ["potato-carrot-pan", "vegan"],
  ["tofu-rice-bowl", "vegan"],
  ["tomato-bean-pot", "vegan"],
  ["potato-quark", "vegetarian"],
  ["banana-oat-pancakes", "vegan"],
  ["spinach-tofu-scramble", "vegan"],
  ["chickpea-lemon-couscous", "vegan"],
  ["potato-white-bean-dip", "vegan"],
  ["lentil-bolognese", "vegan"],
  ["chili-sin-carne", "vegan"],
  ["mushroom-cream-pasta", "vegetarian"],
  ["mushroom-plant-pasta", "vegan"],
  ["chickpea-pepper-rice", "vegan"],
  ["tomato-mozzarella-toast", "vegetarian"],
  ["zucchini-fritters", "vegetarian"],
  ["peanut-rice-noodles", "vegan"],
  ["potato-leek-soup", "vegan"],
  ["pumpkin-chickpea-bake", "vegan"],
  ["red-lentil-spinach-curry", "vegan"],
  ["sweet-potato-beans", "vegan"],
  ["egg-broccoli-rice", "vegetarian"],
  ["beetroot-feta-salad", "vegetarian"],
  ["white-bean-tomato-toast", "vegan"],
  ["coconut-broccoli-rice", "vegan"],
  ["apple-carrot-slaw", "vegan"],
  ["quinoa-avocado-bean-bowl", "vegan"],
  ["carrot-ginger-soup", "vegan"],
  ["apple-yoghurt-oats", "vegetarian"],
  ["chickpea-cucumber-yoghurt-wraps", "vegetarian"],
  ["soy-mince-tacos", "vegan"],
  ["milk-apple-pancakes", "vegetarian"],
  ["oat-apple-pancakes", "vegan"],
  ["smoked-tofu-noodle-pan", "vegan"],
  ["black-bean-avocado-rice", "vegan"],
  ["cauliflower-tahini-wraps", "vegan"],
  ["cabbage-potato-skillet", "vegan"],
  ["miso-pak-choi-udon", "vegan"],
  ["pea-lemon-risotto", "vegetarian"],
  ["tomato-mozzarella-gnocchi", "vegetarian"],
  ["pear-walnut-yoghurt", "vegetarian"],
  ["carrot-hummus-bulgur", "vegan"],
  ["potato-herb-scrambled-eggs", "vegetarian"],
  ["aubergine-tomato-lentils", "vegan"],
]);

// A related recipe is a separately edited, complete recipe, not an automatic
// substitution or an assertion that two ingredients are interchangeable.
const variants = new Map<string, string[]>([
  ["spinach-omelette", ["spinach-tofu-scramble"]],
  ["tuna-lemon-couscous", ["chickpea-lemon-couscous"]],
  ["potato-quark", ["potato-white-bean-dip"]],
  ["minced-meat-bolognese", ["lentil-bolognese"]],
  ["chili-con-carne", ["chili-sin-carne"]],
  ["mushroom-cream-pasta", ["mushroom-plant-pasta"]],
  ["chicken-pepper-rice", ["chickpea-pepper-rice"]],
  ["minced-meat-tacos", ["soy-mince-tacos"]],
  ["milk-apple-pancakes", ["oat-apple-pancakes"]],
  ["chicken-noodle-pan", ["smoked-tofu-noodle-pan"]],
]);

/** The fixed starter set is local, independent of user data and never edited in place. */
function dictionary(locale: string): typeof de {
  return locale === "en" ? en : de;
}

/** Messages remain in i18n; select the supported locale with German fallback. */
export function starterCatalogMessages(locale: string) {
  const {
    heading,
    intro,
    ingredientHint,
    minutes,
    servings,
    review,
    search,
    filter,
    sort,
    all,
    quick,
    few,
    vegetarian,
    vegan,
    curated,
    time,
    ingredients,
    reset,
    empty,
    results,
    dietHint,
    variantLabel,
    variantCompare,
    variantCompareHint,
    variantRemoved,
    variantAdded,
    variantQuantities,
    variantFullRecipe,
    variantPreparation,
    variantReview,
    showMore,
    pantryMatch,
    pantrySort,
    pantryUnknown,
    pantryHint,
    pantryAll,
    pantryMissing,
    guide,
  } = dictionary(locale);
  return {
    heading,
    intro,
    ingredientHint,
    minutes,
    servings,
    review,
    search,
    filter,
    sort,
    all,
    quick,
    few,
    vegetarian,
    vegan,
    curated,
    time,
    ingredients,
    reset,
    empty,
    results,
    dietHint,
    variantLabel,
    variantCompare,
    variantCompareHint,
    variantRemoved,
    variantAdded,
    variantQuantities,
    variantFullRecipe,
    variantPreparation,
    variantReview,
    showMore,
    pantryMatch,
    pantrySort,
    pantryUnknown,
    pantryHint,
    pantryAll,
    pantryMissing,
    guide,
  };
}

/** Return independent copies so editing a prefilled form never changes the catalogue. */
export function starterCatalog(locale: string): StarterRecipe[] {
  const recipes = dictionary(locale).recipes;
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  return recipes.map((recipe) => ({
    ...recipe,
    diet: diets.get(recipe.id) ?? null,
    ingredients: recipe.ingredients.map((ingredient) => ({ ...ingredient })),
    variants: (variants.get(recipe.id) ?? []).flatMap((id) => {
      const target = byId.get(id);
      const diet = diets.get(id);
      return target && diet ? [{ id, name: target.name, diet }] : [];
    }),
  }));
}

export function starterRecipe(
  id: unknown,
  locale: string,
): StarterRecipe | undefined {
  if (typeof id !== "string") return undefined;
  return starterCatalog(locale).find((recipe) => recipe.id === id);
}

/** Compare only editorially linked, complete recipes. This never changes either recipe or
 * treats an ingredient as interchangeable. Differences are based on IDs, not translated names. */
export function compareStarterVariant(
  sourceId: unknown,
  variantId: unknown,
  locale: string,
  pantry: ReadonlySet<number> | null = null,
) {
  const source = starterRecipe(sourceId, locale);
  if (!source?.variants.some(({ id }) => id === variantId)) return undefined;
  const variant = starterRecipe(variantId, locale);
  if (!variant) return undefined;
  const sourceLines = new Map(
    source.ingredients.map((line) => [line.ingredientId, line]),
  );
  const variantLines = new Map(
    variant.ingredients.map((line) => [line.ingredientId, line]),
  );
  const removed = source.ingredients.filter(
    ({ ingredientId }) => !variantLines.has(ingredientId),
  );
  const added = variant.ingredients.filter(
    ({ ingredientId }) => !sourceLines.has(ingredientId),
  );
  const quantityChanges = variant.ingredients.flatMap((line) => {
    const previous = sourceLines.get(line.ingredientId);
    return previous && previous.quantity !== line.quantity
      ? [{ source: previous, variant: line }]
      : [];
  });
  const missing = (recipe: StarterRecipe) => {
    if (pantry === null) return [];
    const ids = new Set(
      missingIngredientIds(
        recipe.ingredients.map(({ ingredientId }) => ingredientId),
        pantry,
      ),
    );
    return recipe.ingredients.filter(({ ingredientId }) =>
      ids.delete(ingredientId),
    );
  };
  const sourceMissingIngredients = missing(source);
  const variantMissingIngredients = missing(variant);
  return {
    source,
    variant,
    removed,
    added,
    quantityChanges,
    sourceMissingIngredients,
    variantMissingIngredients,
    sourceMissingCount:
      pantry === null ? null : sourceMissingIngredients.length,
    variantMissingCount:
      pantry === null ? null : variantMissingIngredients.length,
  };
}

const QUICK_MINUTES = 20;
const FEW_INGREDIENTS = 6;

type DiscoveryOptions = {
  query?: unknown;
  filter?: unknown;
  sort?: unknown;
  quickOnly?: unknown;
  fewOnly?: unknown;
};

/** Search both the accent-free spelling and the German transliterated spelling.
 * Keep the canonical catalogue names untouched. */
function searchForms(value: string, locale: string): string[] {
  const normalized = value
    .toLocaleLowerCase(locale === "en" ? "en" : "de")
    .normalize("NFD")
    .replace(/ß/g, "ss");
  const fold = (text: string) => text.replace(/\p{M}/gu, "");
  return [fold(normalized), fold(normalized.replace(/([aou])\u0308/g, "$1e"))];
}

/** Pure discovery: unexpected controls are treated as the default. No user preferences are read. */
export function selectStarterRecipes(
  locale: string,
  options: DiscoveryOptions = {},
): StarterRecipe[] {
  const terms =
    typeof options.query === "string"
      ? options.query
          .split(/[\s,]+/u)
          .filter(Boolean)
          .map((term) => searchForms(term, locale))
      : [];
  const result = starterCatalog(locale).filter((recipe) => {
    if (terms.length) {
      const names = [
        recipe.name,
        ...recipe.ingredients.map(({ name }) => name),
      ].flatMap((name) => searchForms(name, locale));
      if (
        !terms.every((forms) =>
          forms.some(
            (term) => term && names.some((name) => name.includes(term)),
          ),
        )
      )
        return false;
    }
    if (options.quickOnly === true && recipe.minutes > QUICK_MINUTES)
      return false;
    if (options.fewOnly === true && recipe.ingredients.length > FEW_INGREDIENTS)
      return false;
    switch (options.filter) {
      case "quick":
        return recipe.minutes <= QUICK_MINUTES;
      case "few":
        return recipe.ingredients.length <= FEW_INGREDIENTS;
      case "vegetarian":
        return recipe.diet === "vegetarian" || recipe.diet === "vegan";
      case "vegan":
        return recipe.diet === "vegan";
      default:
        return true;
    }
  });
  // Modern JS sorting is stable; ties keep the editorial order.
  switch (options.sort) {
    case "time":
      return result.sort((a, b) => a.minutes - b.minutes);
    case "ingredients":
      return result.sort((a, b) => a.ingredients.length - b.ingredients.length);
    default:
      return result;
  }
}

/**
 * Match only the already supplied pantry's canonical IDs. Unknown data never means an empty
 * pantry; no amount, ingredient substitution, recipe import, storage or preference is inferred.
 */
export function selectMatchedStarterRecipes(
  locale: string,
  options: DiscoveryOptions,
  pantry: ReadonlySet<number> | null,
) {
  const result = selectStarterRecipes(locale, options).map((recipe) => {
    const missing =
      pantry === null
        ? null
        : new Set(
            missingIngredientIds(
              recipe.ingredients.map((line) => line.ingredientId),
              pantry,
            ),
          );
    const missingIngredients = recipe.ingredients
      .filter((line) => missing?.delete(line.ingredientId))
      .map(({ ingredientId, name }) => ({ ingredientId, name }));
    return {
      ...recipe,
      missingCount: missing === null ? null : missingIngredients.length,
      missingIngredients,
    };
  });
  // Ties preserve curated order, and unknown pantry data leaves that order intact.
  return options.sort === "pantry" && pantry !== null
    ? result.sort(
        (a, b) => a.missingIngredients.length - b.missingIngredients.length,
      )
    : result;
}
