import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  confirmAccount,
  resetSession,
  sessionRevision,
} from "../account/useSession";
import {
  useCookingSession,
  suggestedMinutes,
  stepIngredientContext,
} from "./cookingSession";
import type { CookingRecipe } from "./cookingRecipe";

const meal: CookingRecipe = {
  id: 8,
  name: "Dough",
  instructions: "Mix flour and water.\nRest for 8 minutes.\nBake.",
  summary: "Simple dough",
  ingredients: [
    { ingredientId: 119, name: "Flour", quantity: "250 g" },
    { ingredientId: 1, name: "Water", quantity: "150 ml" },
    { ingredientId: 2, name: "Salt", quantity: "1 tsp" },
  ],
  servings: 2,
  preparationMinutes: 20,
};
beforeEach(() => {
  resetSession();
  confirmAccount("cook@example.test", null, "42");
});
afterEach(resetSession);

describe("one active cooking session", () => {
  it("snapshots the chosen plan and resumes its exact progress across route consumers", () => {
    const current = useCookingSession();
    const recipe = structuredClone(meal);
    expect(current.start(recipe, new Set([119]))).toBe("started");
    recipe.ingredients[0]!.quantity = "1 kg";
    recipe.name = "Changed";
    current.toggleStep();
    current.pause();
    const next = useCookingSession();
    expect(next.meal.value).toMatchObject({
      recipe: { name: "Dough", ingredients: meal.ingredients },
      active: 1,
      completed: [0],
      missingIds: [119],
      paused: true,
    });
    next.resume();
    expect(next.meal.value?.active).toBe(1);
    next.choose(0);
    expect(next.meal.value?.completed).toEqual([0]);
    next.toggleStep();
    expect(next.meal.value?.completed).toEqual([]);
  });

  it("requires replacement of a different meal and clears on logout or account revision", () => {
    const current = useCookingSession();
    current.start(meal);
    expect(current.start({ ...meal, servings: 4 })).toBe("busy");
    expect(current.meal.value?.recipe.servings).toBe(2);
    expect(current.start({ ...meal, servings: 4 }, null, true)).toBe("started");
    expect(current.meal.value?.recipe.servings).toBe(4);
    sessionRevision.value++;
    expect(current.meal.value).toBeNull();
    current.start(meal);
    confirmAccount("other@example.test", null, "43");
    expect(current.meal.value).toBeNull();
  });

  it("cannot start without a confirmed identity, and finishes without any pantry mutation", () => {
    const current = useCookingSession();
    resetSession();
    expect(current.start(meal)).toBe("unavailable");
    confirmAccount("cook@example.test", null, "42");
    current.start(meal);
    current.toggleStep();
    current.toggleStep();
    current.toggleStep();
    expect(current.meal.value?.completed).toEqual([0, 1, 2]);
    current.finish();
    expect(current.meal.value).toBeNull();
  });

  it("uses an absolute deadline, survives resume and tolerates step navigation", () => {
    const current = useCookingSession();
    current.start(meal);
    current.choose(1);
    current.startTimer(8, 1_000);
    expect(current.remainingSeconds(3_000)).toBe(478);
    current.choose(2);
    current.pause();
    expect(current.remainingSeconds(4_000)).toBe(477);
    current.pauseTimer(4_000);
    expect(current.remainingSeconds(100_000)).toBe(477);
    current.resumeTimer(100_000);
    expect(current.remainingSeconds(101_000)).toBe(476);
    expect(current.remainingSeconds(1_000_000)).toBe(0);
    current.resetTimer();
    expect(current.remainingSeconds(1_000_000)).toBe(480);
  });
});

describe("free-text step helpers", () => {
  it("matches complete names only, retains recipe totals, and falls back without guesses", () => {
    expect(
      stepIngredientContext("Mix FLOUR and water.", meal.ingredients),
    ).toEqual({
      matched: true,
      ingredients: meal.ingredients.slice(0, 2),
    });
    expect(stepIngredientContext("Salted butter.", meal.ingredients)).toEqual({
      matched: false,
      ingredients: meal.ingredients,
    });
  });
  it("suggests only unambiguous single minutes, not ranges or multiple durations", () => {
    expect(suggestedMinutes("Rest 8 minutes.")).toBe(8);
    expect(suggestedMinutes("8 Minuten köcheln.")).toBe(8);
    expect(suggestedMinutes("Rest 8-10 minutes.")).toBeNull();
    expect(suggestedMinutes("Heat 5 min, then cook 3 min.")).toBeNull();
    expect(suggestedMinutes("Add 8 g salt.")).toBeNull();
  });
});
