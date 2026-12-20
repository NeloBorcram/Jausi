import type { PantryItem } from "./usePantry";

/** The ingredient id of a mocked PUT or DELETE /pantry/{ingredientId} request. */
export function idOf(options: unknown): number {
  return Number(
    (options as { params: { ingredientId: number } }).params.ingredientId,
  );
}

/** Names of the items shown by a pantry, in order. */
export function names(p: { items: { value: PantryItem[] } }): string[] {
  return p.items.value.map((i) => i.name);
}
