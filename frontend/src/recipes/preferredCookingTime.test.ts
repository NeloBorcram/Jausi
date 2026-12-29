import { describe, expect, it } from "vitest";
import { preferCookingTime, preferredTime } from "./preferredCookingTime";

const legacy = {
  enabled: true,
  diet: null,
  preferredCookingMinutes: 30,
  preferredServings: null,
} as const;

describe("optional cooking time preference", () => {
  it("preserves exact legacy values rather than inventing bounds", () => {
    expect(preferredTime(legacy)).toEqual({ min: 30, max: 30 });
    expect(
      preferredTime({
        ...legacy,
        preferredCookingMinutes: 45,
        preferredCookingMinutesMin: 15,
        preferredCookingMinutesMax: 45,
      }),
    ).toEqual({ min: 15, max: 45 });
    expect(
      preferredTime({ ...legacy, preferredCookingMinutes: null }),
    ).toBeNull();
    expect(preferredTime({ ...legacy, enabled: false })).toBeNull();
  });

  it("prefers in-band items but retains unknown and out-of-band times", () => {
    const recipes = [
      { id: 1, minutes: 60 },
      { id: 2, minutes: null },
      { id: 3, minutes: 20 },
      { id: 4, minutes: 45 },
      { id: 5, minutes: 10 },
    ];
    expect(
      preferCookingTime(recipes, { min: 15, max: 45 }).map((r) => r.id),
    ).toEqual([3, 4, 1, 2, 5]);
    expect(preferCookingTime(recipes, null)).toEqual(recipes);
    expect(recipes.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
  });
});
