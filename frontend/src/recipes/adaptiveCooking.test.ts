import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { confirmAccount, resetSession } from "../account/useSession";
import { selectCookingVariant } from "./adaptiveCooking";
import type { CookingRecipe } from "./cookingRecipe";
import { useCookingSession } from "./cookingSession";

const recipe: CookingRecipe = {
  id: 8,
  name: "Test pan",
  ingredients: [
    { ingredientId: 95, name: "Chicken", quantity: "250 g" },
    { ingredientId: 108, name: "Rice", quantity: "140 g" },
  ],
  instructions: "Fry chicken.\nServe with rice.",
  servings: 2,
  preparationMinutes: 20,
  cooking: {
    stepDetails: [
      {
        stepIndex: 0,
        details: "Fry in two batches.",
        durationMinutes: 6,
        heat: "medium-high",
      },
    ],
    variants: [
      {
        kind: "vegetarian",
        ingredients: [{ ingredientId: 71, name: "Egg", quantity: "3" }],
        steps: ["Cook the egg.", "Serve."],
        servings: 1,
        preparationMinutes: 12,
      },
      {
        kind: "vegan",
        ingredients: [
          { ingredientId: 33, name: "Mushroom", quantity: "400 g" },
          { ingredientId: 162, name: "Chickpeas", quantity: "160 g" },
        ],
        steps: ["Fry mushrooms.", "Add chickpeas.", "Serve."],
        stepDetails: [
          {
            stepIndex: 1,
            details: "Heat together.",
            beginner: "Stir with a spatula.",
            readyWhen: "Everything is hot.",
            commonMistakes: "Do not scorch.",
            durationMinutes: 8,
            heat: "low",
          },
        ],
        servings: 3,
        preparationMinutes: 25,
      },
    ],
  },
};

beforeEach(() => {
  resetSession();
  confirmAccount("cook@example.test", null, "42");
});
afterEach(resetSession);

describe("explicit adaptive cooking variants", () => {
  it("uses the chosen recipe snapshot instead of substituting only ingredients", () => {
    const source = structuredClone(recipe);
    const vegan = selectCookingVariant(source, "vegan");
    expect(vegan).toMatchObject({
      id: 8,
      variantKind: "vegan",
      ingredients: recipe.cooking!.variants![1]!.ingredients,
      instructions: "Fry mushrooms.\nAdd chickpeas.\nServe.",
      servings: 3,
      preparationMinutes: 25,
      cooking: { stepDetails: recipe.cooking!.variants![1]!.stepDetails },
    });
    expect(vegan.cooking?.stepDetails).not.toEqual(recipe.cooking!.stepDetails);
    const vegetarian = selectCookingVariant(source, "vegetarian");
    expect(vegetarian).toMatchObject({
      id: 8,
      variantKind: "vegetarian",
      instructions: "Cook the egg.\nServe.",
      ingredients: recipe.cooking!.variants![0]!.ingredients,
      servings: 1,
      preparationMinutes: 12,
    });
    expect(vegetarian.cooking?.stepDetails ?? []).toEqual([]);
    expect(source).toEqual(recipe);
    expect(selectCookingVariant(source, "original").instructions).toEqual(
      recipe.instructions,
    );
  });

  it("snapshots nested hints, exact ingredients and progress when the session is started", () => {
    const source = structuredClone(recipe);
    const vegan = selectCookingVariant(source, "vegan");
    const current = useCookingSession();
    expect(current.start(vegan)).toBe("started");
    vegan.ingredients[0]!.quantity = "999 g";
    vegan.cooking!.stepDetails![0]!.beginner = "Changed after launch.";
    source.cooking!.variants![1]!.steps[1] = "Changed source.";
    current.toggleStep();
    current.startTimer(8, 1_000);
    current.pause();

    const resumed = useCookingSession();
    expect(resumed.meal.value).toMatchObject({
      recipe: {
        variantKind: "vegan",
        instructions: "Fry mushrooms.\nAdd chickpeas.\nServe.",
        ingredients: recipe.cooking!.variants![1]!.ingredients,
        cooking: { stepDetails: recipe.cooking!.variants![1]!.stepDetails },
      },
      active: 1,
      completed: [0],
      paused: true,
    });
    expect(resumed.remainingSeconds(3_000)).toBe(478);
    resumed.resume();
    expect(resumed.start(selectCookingVariant(recipe, "original"))).toBe(
      "busy",
    );
    expect(resumed.start(selectCookingVariant(recipe, "vegan"))).toBe(
      "resumed",
    );
    expect(resumed.meal.value?.active).toBe(1);
    expect(resumed.meal.value?.completed).toEqual([0]);
  });

  it("keeps a legacy recipe cookable without inventing detail or variant fields", () => {
    const legacy = { ...recipe };
    delete legacy.cooking;
    const original = selectCookingVariant(legacy, "original");
    expect(original.ingredients).toEqual(legacy.ingredients);
    expect(original.instructions).toEqual(legacy.instructions);
    expect(original.cooking?.stepDetails ?? []).toEqual([]);
    expect(useCookingSession().start(original)).toBe("started");
  });
});
