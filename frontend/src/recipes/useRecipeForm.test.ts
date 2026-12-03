import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import { fieldErrorText, i18n } from "../i18n";
import { TOMATENREIS, apiError, ok } from "./testData";
import { useRecipeForm } from "./useRecipeForm";

// US-04 (issue #5) and US-06 (issue #7): form state, against a mocked API client.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const REIS = { id: 108, name: "Reis" };
const TOMATE = { id: 1, name: "Tomate" };
const ZWIEBEL = { id: 3, name: "Zwiebel" };

beforeEach(() => {
  requestMock.mockReset();
});

describe("create recipe (US-04)", () => {
  it("AK 1: sends name, ingredients with quantities and instructions", async () => {
    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);
    const form = useRecipeForm();
    form.name.value = "Tomatenreis";
    form.instructions.value = "Reis kochen, Tomaten unterheben.";
    form.addIngredient(REIS);
    form.addIngredient(TOMATE);
    form.setQuantity(108, "200 g");

    const saved = await form.save();

    expect(saved).toEqual(TOMATENREIS);
    expect(requestMock).toHaveBeenCalledExactlyOnceWith("post", "/recipes", {
      body: {
        name: "Tomatenreis",
        ingredients: [
          { ingredientId: 108, quantity: "200 g" },
          { ingredientId: 1 },
        ],
        instructions: "Reis kochen, Tomaten unterheben.",
      },
    });
    expect(form.fieldErrors.value).toEqual([]);
  });

  it("AK 2: API field errors are kept per field and translated", async () => {
    requestMock.mockResolvedValueOnce(
      apiError(400, "VALIDATION", [
        { field: "name", reason: "REQUIRED" },
        { field: "instructions", reason: "REQUIRED" },
      ]) as never,
    );
    const form = useRecipeForm();
    form.addIngredient(REIS);

    const saved = await form.save();

    expect(saved).toBeNull();
    expect(form.errorFor("name")).toBe(
      fieldErrorText({ field: "name", reason: "REQUIRED" }),
    );
    expect(form.errorFor("name")).toBe("Name: Bitte ausfüllen.");
    expect(form.errorFor("instructions")).toBe("Zubereitung: Bitte ausfüllen.");
    expect(form.errorFor("ingredients")).toBeUndefined();
  });

  it("AK 2: a new save clears the errors of the previous one", async () => {
    requestMock.mockResolvedValueOnce(
      apiError(400, "VALIDATION", [
        { field: "name", reason: "REQUIRED" },
      ]) as never,
    );
    const form = useRecipeForm();
    await form.save();
    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);

    await form.save();

    expect(form.fieldErrors.value).toEqual([]);
    expect(form.errorFor("name")).toBeUndefined();
  });

  it("AK 3: a name that already exists is shown at the name field", async () => {
    requestMock.mockResolvedValueOnce(
      apiError(409, "CONFLICT", [
        { field: "name", reason: "ALREADY_EXISTS" },
      ]) as never,
    );
    const form = useRecipeForm();
    form.name.value = "tomatenreis";

    const saved = await form.save();

    expect(saved).toBeNull();
    expect(form.errorFor("name")).toBe("Name: Gibt es bereits.");
    expect(form.name.value).toBe("tomatenreis");
  });

  it("AK 4: adding an ingredient twice shows a hint and keeps it once", () => {
    const form = useRecipeForm();
    form.addIngredient(REIS);
    expect(form.duplicateHint.value).toBe(false);

    form.addIngredient(REIS);

    expect(form.duplicateHint.value).toBe(true);
    expect(form.lines.value.map((l) => l.ingredientId)).toEqual([108]);
  });

  it("AK 4: keeps the quantity already entered when re-adding", () => {
    const form = useRecipeForm();
    form.addIngredient(REIS);
    form.setQuantity(108, "200 g");

    form.addIngredient(REIS);

    expect(form.lines.value).toEqual([
      { ingredientId: 108, name: "Reis", quantity: "200 g" },
    ]);
  });

  it("AK 4: the hint goes away when another ingredient is added", () => {
    const form = useRecipeForm();
    form.addIngredient(REIS);
    form.addIngredient(REIS);

    form.addIngredient(TOMATE);

    expect(form.duplicateHint.value).toBe(false);
    expect(form.lines.value).toHaveLength(2);
  });

  it("AK 4: the hint text exists in German", () => {
    expect(i18n.global.te("recipes.form.duplicateIngredient")).toBe(true);
  });

  it("removes an ingredient from the form", () => {
    const form = useRecipeForm();
    form.addIngredient(REIS);
    form.addIngredient(TOMATE);

    form.removeIngredient(1);

    expect(form.lines.value.map((l) => l.name)).toEqual(["Reis"]);
  });

  it("reports offline without losing the input", async () => {
    requestMock.mockResolvedValueOnce({ ok: false, kind: "offline" } as never);
    const form = useRecipeForm();
    form.name.value = "Tomatenreis";

    const saved = await form.save();

    expect(saved).toBeNull();
    expect(form.failure.value).toEqual({ kind: "offline" });
    expect(form.name.value).toBe("Tomatenreis");
    expect(form.saving.value).toBe(false);
  });
});

describe("edit recipe (US-06)", () => {
  it("loads the recipe into the form", async () => {
    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);
    const form = useRecipeForm(7);

    await form.load();

    expect(requestMock).toHaveBeenCalledWith("get", "/recipes/{id}", {
      params: { id: 7 },
    });
    expect(form.name.value).toBe("Tomatenreis");
    expect(form.instructions.value).toBe("Reis kochen, Tomaten unterheben.");
    expect(form.lines.value).toEqual([
      { ingredientId: 108, name: "Reis", quantity: "200 g" },
      { ingredientId: 1, name: "Tomate", quantity: "" },
    ]);
  });

  it("AK 1: saves changed instructions with PUT", async () => {
    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);
    const form = useRecipeForm(7);
    await form.load();
    form.instructions.value = "Neu.";
    requestMock.mockResolvedValueOnce(
      ok({ ...TOMATENREIS, instructions: "Neu." }) as never,
    );

    const saved = await form.save();

    expect(saved?.instructions).toBe("Neu.");
    expect(requestMock).toHaveBeenLastCalledWith("put", "/recipes/{id}", {
      params: { id: 7 },
      body: {
        name: "Tomatenreis",
        ingredients: [
          { ingredientId: 108, quantity: "200 g" },
          { ingredientId: 1 },
        ],
        instructions: "Neu.",
      },
    });
  });

  it("AK 2: removing Tomate, adding Zwiebel and a quantity for Reis", async () => {
    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);
    const form = useRecipeForm(7);
    await form.load();
    form.removeIngredient(1);
    form.addIngredient(ZWIEBEL);
    form.setQuantity(108, "200 g");
    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);

    await form.save();

    expect(requestMock).toHaveBeenLastCalledWith(
      "put",
      "/recipes/{id}",
      expect.objectContaining({
        body: expect.objectContaining({
          ingredients: [
            { ingredientId: 108, quantity: "200 g" },
            { ingredientId: 3 },
          ],
        }),
      }),
    );
  });

  it("AK 3: an empty name from the API is shown at the field", async () => {
    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);
    const form = useRecipeForm(7);
    await form.load();
    form.name.value = "";
    requestMock.mockResolvedValueOnce(
      apiError(400, "VALIDATION", [
        { field: "name", reason: "REQUIRED" },
      ]) as never,
    );

    const saved = await form.save();

    expect(saved).toBeNull();
    expect(form.errorFor("name")).toBe("Name: Bitte ausfüllen.");
  });
});
