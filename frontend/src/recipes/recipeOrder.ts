/**
 * Natural order of recipe names in the given UI language (#210): numbers by value,
 * case ignored, umlauts next to their base letter. Returns a new list; the input stays unchanged.
 */
export function sortRecipesByName<T extends { name: string }>(
  list: readonly T[],
  locale: string,
): T[] {
  return [...list].sort((a, b) =>
    a.name.localeCompare(b.name, locale, {
      numeric: true,
      sensitivity: "base",
    }),
  );
}
