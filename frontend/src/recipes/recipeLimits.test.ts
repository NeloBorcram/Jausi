import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import { i18n } from "../i18n";
import { TOMATENREIS, apiError, ok } from "./testData";
import { MAX_INGREDIENTS, useRecipeForm } from "./useRecipeForm";

// T14: recipe limits (name 100, quantity 50, instructions 10,000, 50 ingredients).

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

beforeEach(() => {
  requestMock.mockReset();
});

function ingredient(n: number) {
  return { id: n, name: `Zutat ${n}` };
}

describe("limit errors from the API (T14)", () => {
  it("maps TOO_LONG on name and instructions to their fields", async () => {
    requestMock.mockResolvedValueOnce(
      apiError(400, "VALIDATION", [
        { field: "name", reason: "TOO_LONG" },
        { field: "instructions", reason: "TOO_LONG" },
      ]) as never,
    );
    const form = useRecipeForm();
    form.addIngredient(ingredient(1));

    expect(await form.save()).toBeNull();

    const tooLong = i18n.global.t("errors.reason.TOO_LONG");
    expect(form.errorFor("name")).toContain(tooLong);
    expect(form.errorFor("name")).toContain(i18n.global.t("errors.field.name"));
    expect(form.errorFor("instructions")).toContain(tooLong);
    expect(form.errorFor("ingredients")).toBeUndefined();
  });

  it("maps TOO_MANY on ingredients to the ingredients field", async () => {
    requestMock.mockResolvedValueOnce(
      apiError(400, "VALIDATION", [
        { field: "ingredients", reason: "TOO_MANY" },
      ]) as never,
    );
    const form = useRecipeForm();
    form.addIngredient(ingredient(1));

    expect(await form.save()).toBeNull();

    expect(form.errorFor("ingredients")).toContain(
      i18n.global.t("errors.reason.TOO_MANY"),
    );
    expect(form.errorFor("name")).toBeUndefined();
  });

  it("maps TOO_LONG on ingredients (too long quantity) to the ingredients field", async () => {
    requestMock.mockResolvedValueOnce(
      apiError(400, "VALIDATION", [
        { field: "ingredients", reason: "TOO_LONG" },
      ]) as never,
    );
    const form = useRecipeForm();
    form.addIngredient(ingredient(1));

    expect(await form.save()).toBeNull();

    expect(form.errorFor("ingredients")).toContain(
      i18n.global.t("errors.reason.TOO_LONG"),
    );
  });
});

describe("ingredient limit in the form (T14)", () => {
  it("allows exactly MAX_INGREDIENTS ingredients without a hint", () => {
    const form = useRecipeForm();
    for (let n = 1; n <= MAX_INGREDIENTS; n++)
      form.addIngredient(ingredient(n));

    expect(MAX_INGREDIENTS).toBe(50);
    expect(form.lines.value).toHaveLength(50);
    expect(form.limitHint.value).toBe(false);
  });

  it("refuses a 51st ingredient and shows the hint", () => {
    const form = useRecipeForm();
    for (let n = 1; n <= MAX_INGREDIENTS; n++)
      form.addIngredient(ingredient(n));

    form.addIngredient(ingredient(51));

    expect(form.lines.value).toHaveLength(50);
    expect(form.lines.value.some((line) => line.ingredientId === 51)).toBe(
      false,
    );
    expect(form.limitHint.value).toBe(true);
  });

  it("removing an ingredient clears the hint and allows adding again", () => {
    const form = useRecipeForm();
    for (let n = 1; n <= MAX_INGREDIENTS; n++)
      form.addIngredient(ingredient(n));
    form.addIngredient(ingredient(51));

    form.removeIngredient(1);
    form.addIngredient(ingredient(51));

    expect(form.limitHint.value).toBe(false);
    expect(form.lines.value).toHaveLength(50);
    expect(form.lines.value.some((line) => line.ingredientId === 51)).toBe(
      true,
    );
  });

  it("a duplicate on a full recipe is still reported as duplicate", () => {
    const form = useRecipeForm();
    for (let n = 1; n <= MAX_INGREDIENTS; n++)
      form.addIngredient(ingredient(n));

    form.addIngredient(ingredient(7));

    expect(form.duplicateHint.value).toBe(true);
    expect(form.lines.value).toHaveLength(50);
  });

  it("a recipe loaded in edit mode with 50 lines also refuses another", async () => {
    requestMock.mockResolvedValueOnce(
      ok({
        ...TOMATENREIS,
        ingredients: Array.from({ length: 50 }, (_, i) => ({
          ingredientId: i + 1,
          name: `Zutat ${i + 1}`,
          quantity: null,
        })),
      }) as never,
    );
    const form = useRecipeForm(7);
    await form.load();

    form.addIngredient(ingredient(99));

    expect(form.lines.value).toHaveLength(50);
    expect(form.limitHint.value).toBe(true);
  });
});
