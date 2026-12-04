import type { PantryItem } from "./usePantry";

export type LetterGroup = { letter: string; items: PantryItem[] };

/**
 * Groups the pantry by first letter without diacritics (anything outside A to Z is "#"),
 * keeping the incoming order.
 */
export function groupByLetter(items: PantryItem[]): LetterGroup[] {
  const groups = new Map<string, PantryItem[]>();
  for (const item of items) {
    // NFD splits "Ä" into "A" and a combining mark, so the first character is the base letter.
    const first = item.name.normalize("NFD").charAt(0).toUpperCase();
    const letter = /^[A-Z]$/.test(first) ? first : "#";
    const group = groups.get(letter);
    if (group) group.push(item);
    else groups.set(letter, [item]);
  }
  return Array.from(groups, ([letter, grouped]) => ({
    letter,
    items: grouped,
  }));
}
