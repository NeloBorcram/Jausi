import type { components } from "../api/schema";

export type PortableRecipe = components["schemas"]["PortableRecipe"];
export type RecipePreview = components["schemas"]["RecipeImportPreview"];
export type IntegrationScope = components["schemas"]["RecipeIntegrationScope"];

export function portableTemplate(language: string): PortableRecipe {
  const en = language === "en";
  return {
    schemaVersion: "1.0",
    language: en ? "en" : "de",
    name: en ? "Rice with tomatoes" : "Tomatenreis",
    servings: 2,
    preparationMinutes: 20,
    ingredients: [
      { name: en ? "Rice" : "Reis", quantity: "200 g" },
      { name: en ? "Tomato" : "Tomate", quantity: "2" },
    ],
    steps: en
      ? ["Cook rice.", "Add chopped tomatoes."]
      : ["Reis kochen.", "Geschnittene Tomaten unterheben."],
  };
}

/** The server is authoritative for the portable schema. Never render unvalidated input. */
export function parsePortableRecipe(raw: string): PortableRecipe {
  if (new TextEncoder().encode(raw).length > 256 * 1024) throw new Error();
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error();
  return data as PortableRecipe;
}

export function withMapping(
  recipe: PortableRecipe,
  index: number,
  ingredientId: number | null,
): PortableRecipe {
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((line, at) =>
      index === at ? { ...line, ingredientId } : { ...line },
    ),
  };
}

export function downloadPortableRecipe(recipe: PortableRecipe): void {
  const blob = new Blob([JSON.stringify(recipe, null, 2) + "\n"], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "jausi-recipe.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
