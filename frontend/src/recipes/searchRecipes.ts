/** Search in the recipe archive: names containing the text, case-insensitive. */
function needle(query: string): string {
  return query.trim().toLocaleLowerCase();
}

export function searchRecipes<T extends { recipe: { name: string } }>(
  items: T[],
  query: string,
): T[] {
  const n = needle(query);
  if (n === "") return items;
  return items.filter((i) => i.recipe.name.toLocaleLowerCase().includes(n));
}

export type NamePart = { text: string; hit: boolean };

/** Splits a name at the first match, so the page can mark it. */
export function splitHighlight(name: string, query: string): NamePart[] {
  const n = needle(query);
  const at = n === "" ? -1 : name.toLocaleLowerCase().indexOf(n);
  if (at < 0) return [{ text: name, hit: false }];
  return [
    { text: name.slice(0, at), hit: false },
    { text: name.slice(at, at + n.length), hit: true },
    { text: name.slice(at + n.length), hit: false },
  ].filter((p) => p.text !== "");
}
