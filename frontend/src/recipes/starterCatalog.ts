import de from "../i18n/starter-catalog/de.json";
import en from "../i18n/starter-catalog/en.json";

type StarterRecipe = (typeof de.recipes)[number];

/** The fixed starter set is local, independent of user data and never edited in place. */
function dictionary(locale: string): typeof de {
  return locale === "en" ? en : de;
}

/** Messages remain in i18n; select the supported locale with German fallback. */
export function starterCatalogMessages(locale: string) {
  const { heading, intro, ingredientHint, minutes, servings, review } =
    dictionary(locale);
  return { heading, intro, ingredientHint, minutes, servings, review };
}

/** Return independent copies so editing a prefilled form never changes the catalogue. */
export function starterCatalog(locale: string): StarterRecipe[] {
  return dictionary(locale).recipes.map((recipe) => ({
    ...recipe,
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
