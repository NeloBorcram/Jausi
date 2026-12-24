import de from "../i18n/starter-catalog/de.json";
import en from "../i18n/starter-catalog/en.json";

type Diet = "vegetarian" | "vegan";
type StarterRecipe = (typeof de.recipes)[number] & { diet: Diet | null };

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
    guide,
  };
}

/** Return independent copies so editing a prefilled form never changes the catalogue. */
export function starterCatalog(locale: string): StarterRecipe[] {
  return dictionary(locale).recipes.map((recipe) => ({
    ...recipe,
    diet: diets.get(recipe.id) ?? null,
    ingredients: recipe.ingredients.map((ingredient) => ({ ...ingredient })),
  }));
}

export function starterRecipe(
  id: unknown,
  locale: string,
): StarterRecipe | undefined {
  if (typeof id !== "string") return undefined;
  return starterCatalog(locale).find((recipe) => recipe.id === id);
}

const QUICK_MINUTES = 20;
const FEW_INGREDIENTS = 6;

/** Pure discovery: unexpected controls are treated as the default. No user preferences are read. */
export function selectStarterRecipes(
  locale: string,
  options: { query?: unknown; filter?: unknown; sort?: unknown } = {},
): StarterRecipe[] {
  const query =
    typeof options.query === "string"
      ? options.query.trim().toLocaleLowerCase(locale === "en" ? "en" : "de")
      : "";
  const result = starterCatalog(locale).filter((recipe) => {
    if (
      query &&
      ![recipe.name, ...recipe.ingredients.map(({ name }) => name)].some(
        (name) =>
          name.toLocaleLowerCase(locale === "en" ? "en" : "de").includes(query),
      )
    )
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
