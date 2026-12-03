import { nextTick } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import { TOMATENREIS, apiError, ok } from "./testData";
import { useRecipeForm } from "./useRecipeForm";

// UX finding 6 (field errors) and 5 (unsaved changes), against a mocked API client.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);
const REIS = { id: 108, name: "Reis" };

beforeEach(() => {
  requestMock.mockReset();
});

async function failedSave(fields: { field: string; reason: string }[]) {
  requestMock.mockResolvedValueOnce(
    apiError(400, "VALIDATION", fields) as never,
  );
  const form = useRecipeForm();
  await form.save();
  return form;
}

describe("field errors disappear on edit", () => {
  it("editing the name clears only the name error", async () => {
    const form = await failedSave([
      { field: "name", reason: "REQUIRED" },
      { field: "instructions", reason: "REQUIRED" },
    ]);

    form.name.value = "T";
    await nextTick();

    expect(form.errorFor("name")).toBeUndefined();
    expect(form.errorFor("instructions")).toBeDefined();
    expect(form.fieldErrors.value).toHaveLength(1);
  });

  it("editing the instructions clears the instructions error", async () => {
    const form = await failedSave([
      { field: "instructions", reason: "REQUIRED" },
    ]);

    form.instructions.value = "Kochen.";
    await nextTick();

    expect(form.errorFor("instructions")).toBeUndefined();
  });

  it("adding or removing an ingredient clears the ingredients error", async () => {
    const form = await failedSave([
      { field: "ingredients", reason: "REQUIRED" },
    ]);

    form.addIngredient(REIS);
    await nextTick();

    expect(form.errorFor("ingredients")).toBeUndefined();

    const again = await failedSave([
      { field: "ingredients", reason: "REQUIRED" },
    ]);
    again.removeIngredient(999);
    await nextTick();
    expect(again.errorFor("ingredients")).toBeUndefined();
  });
});

describe("focus after a failed save", () => {
  it("points at the first field with an error in page order", async () => {
    const form = await failedSave([
      { field: "instructions", reason: "REQUIRED" },
      { field: "ingredients", reason: "REQUIRED" },
    ]);
    expect(form.firstErrorField.value).toBe("ingredients");

    form.addIngredient(REIS);
    await nextTick();
    expect(form.firstErrorField.value).toBe("instructions");
  });

  it("is undefined without errors", () => {
    expect(useRecipeForm().firstErrorField.value).toBeUndefined();
  });
});

describe("unsaved changes", () => {
  it("a fresh create form is not dirty", () => {
    expect(useRecipeForm().dirty.value).toBe(false);
  });

  it("typing, adding an ingredient or a quantity makes the form dirty", () => {
    const a = useRecipeForm();
    a.name.value = "x";
    expect(a.dirty.value).toBe(true);

    const b = useRecipeForm();
    b.instructions.value = "x";
    expect(b.dirty.value).toBe(true);

    const c = useRecipeForm();
    c.addIngredient(REIS);
    expect(c.dirty.value).toBe(true);
    c.removeIngredient(108);
    expect(c.dirty.value).toBe(false);

    const d = useRecipeForm();
    d.addIngredient(REIS);
    d.setQuantity(108, "1 kg");
    expect(d.dirty.value).toBe(true);
  });

  it("changing a value back to the original is not dirty", () => {
    const form = useRecipeForm();
    form.name.value = "x";
    form.name.value = "";
    expect(form.dirty.value).toBe(false);
  });

  it("an edit form is clean after load and dirty after a change", async () => {
    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);
    const form = useRecipeForm(7);
    await form.load();
    expect(form.dirty.value).toBe(false);

    form.name.value = "Anders";
    expect(form.dirty.value).toBe(true);
  });

  it("a successful save makes the form clean, a failed save does not", async () => {
    const form = useRecipeForm();
    form.name.value = "Tomatenreis";
    requestMock.mockResolvedValueOnce(
      apiError(400, "VALIDATION", [
        { field: "ingredients", reason: "REQUIRED" },
      ]) as never,
    );
    await form.save();
    expect(form.dirty.value).toBe(true);

    requestMock.mockResolvedValueOnce(ok(TOMATENREIS) as never);
    await form.save();
    expect(form.dirty.value).toBe(false);
  });
});
