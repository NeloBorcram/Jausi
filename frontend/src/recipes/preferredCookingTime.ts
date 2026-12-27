import type { ResponseData } from "../api/client";

export type CookingTimeRange = Readonly<{ min: number; max: number }>;

type Preferences = ResponseData<"/account/preferences", "get">;

/** Legacy exact time remains an exact point, never an invented range. */
export function preferredTime(
  preferences: Preferences,
): CookingTimeRange | null {
  if (!preferences.enabled) return null;
  const minimum = preferences.preferredCookingMinutesMin;
  const maximum = preferences.preferredCookingMinutesMax;
  const legacy = minimum === undefined && maximum === undefined;
  const min = legacy ? preferences.preferredCookingMinutes : minimum;
  const max = legacy ? preferences.preferredCookingMinutes : maximum;
  if (
    typeof min !== "number" ||
    typeof max !== "number" ||
    !Number.isInteger(min) ||
    !Number.isInteger(max) ||
    min < 1 ||
    max > 240 ||
    min > max ||
    max !== preferences.preferredCookingMinutes
  )
    return null;
  return { min, max };
}

/** A soft boost only. Unknown and out-of-range times stay in the result. */
export function preferCookingTime<T extends { minutes: number | null }>(
  recipes: readonly T[],
  range: CookingTimeRange | null,
): T[] {
  if (!range) return [...recipes];
  const matches = (recipe: T) =>
    recipe.minutes !== null &&
    recipe.minutes >= range.min &&
    recipe.minutes <= range.max;
  return [...recipes].sort((a, b) => Number(matches(b)) - Number(matches(a)));
}
