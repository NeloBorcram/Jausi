import type { PantryItem } from "./usePantry";

export type LetterGroup = { letter: string; items: PantryItem[] };

/**
 * Groups the pantry by first letter without diacritics (anything outside A to Z is "#"),
 * keeping the incoming order. Stub: not implemented yet.
 */
export function groupByLetter(items: PantryItem[]): LetterGroup[] {
  void items;
  return [];
}
