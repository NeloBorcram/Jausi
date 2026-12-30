import type { components } from "../api/schema";
import type { CookingRecipe } from "./cookingRecipe";
export type CookingContent = components["schemas"]["RecipeCooking"];
export type Variant = NonNullable<CookingContent["variants"]>[number];
export type VariantKind = "original" | Variant["kind"];
export type StepDetail = NonNullable<CookingContent["stepDetails"]>[number];
export type CookingLayout = components["schemas"]["CookingLayout"]["layout"];

/** A variant is an explicitly authored full snapshot, never an inferred substitution. */
export function selectCookingVariant(
  recipe: CookingRecipe,
  kind: VariantKind,
): CookingRecipe {
  if (kind === "original") return recipe;
  const variant = recipe.cooking?.variants?.find((item) => item.kind === kind);
  if (!variant || variant.ingredients.some((line) => !line.ingredientId))
    return recipe;
  return {
    ...recipe,
    variantKind: kind,
    ingredients: variant.ingredients.map((line) => ({
      ingredientId: line.ingredientId!,
      name: line.name,
      quantity: line.quantity ?? null,
    })),
    instructions: variant.steps.join("\n"),
    servings: variant.servings ?? null,
    preparationMinutes: variant.preparationMinutes ?? null,
    cooking: { stepDetails: variant.stepDetails },
  };
}

export function detailAt(
  recipe: CookingRecipe,
  index: number,
): StepDetail | undefined {
  return recipe.cooking?.stepDetails?.find((item) => item.stepIndex === index);
}
