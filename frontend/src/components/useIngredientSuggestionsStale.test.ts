import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import {
  useIngredientSuggestions,
  type Ingredient,
} from "./useIngredientSuggestions";

// Review of the ingredient input: Enter must not take over a suggestion from
// an outdated list, and Escape closes the list (combobox pattern).

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);
const SALAMI: Ingredient = { id: 201, name: "Salami" };
const SALZ: Ingredient = { id: 202, name: "Salz" };
const DEBOUNCE_MS = 150;

beforeEach(() => {
  vi.useFakeTimers();
  requestMock.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  const onSelect = vi.fn<(ingredient: Ingredient) => void>();
  return { onSelect, input: useIngredientSuggestions({ onSelect }) };
}

async function typeFound(
  input: ReturnType<typeof useIngredientSuggestions>,
  text: string,
  ...found: Ingredient[]
): Promise<void> {
  requestMock.mockResolvedValueOnce({ ok: true, data: found } as never);
  const done = input.update(text);
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  await done;
}

/** Types text whose search is still waiting for the debounce. */
function typePending(
  input: ReturnType<typeof useIngredientSuggestions>,
  text: string,
  ...found: Ingredient[]
): void {
  requestMock.mockResolvedValueOnce({ ok: true, data: found } as never);
  void input.update(text);
}

describe("Enter while the list is outdated", () => {
  it("removes the highlight as soon as the text changes", async () => {
    const { input } = setup();
    await typeFound(input, "Sal", SALAMI, SALZ);
    input.move(1);
    expect(input.active.value).toBe(0);

    typePending(input, "Salz", SALZ);

    expect(input.active.value).toBe(-1);
  });

  it("does not take over the formerly highlighted suggestion", async () => {
    const { input, onSelect } = setup();
    await typeFound(input, "Sal", SALAMI, SALZ);

    typePending(input, "Salz", SALZ);
    input.confirm();

    expect(onSelect).not.toHaveBeenCalledWith(SALAMI);
  });

  it("takes over an exact name match from the shown list", async () => {
    const { input, onSelect } = setup();
    await typeFound(input, "Sal", SALAMI, SALZ);

    typePending(input, "Salz", SALZ);
    input.confirm();

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(SALZ);
  });

  it("matches the name case-insensitively", async () => {
    const { input, onSelect } = setup();
    await typeFound(input, "Sal", SALAMI, SALZ);

    typePending(input, "sALZ", SALZ);
    input.confirm();

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(SALZ);
  });

  it("takes over nothing without an exact name match", async () => {
    const { input, onSelect } = setup();
    await typeFound(input, "Sal", SALAMI, SALZ);

    typePending(input, "Sala");
    input.confirm();

    expect(onSelect).not.toHaveBeenCalled();
  });

  it("takes over nothing while the request is still on its way", async () => {
    const { input, onSelect } = setup();
    await typeFound(input, "Sal", SALAMI, SALZ);

    // Debounce is over, but the server has not answered yet.
    requestMock.mockReturnValueOnce(new Promise(() => {}) as never);
    void input.update("Sala");
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    input.confirm();

    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("Escape", () => {
  it("closes the list and removes the highlight", async () => {
    const { input } = setup();
    await typeFound(input, "Sal", SALAMI, SALZ);

    input.close();

    expect(input.suggestions.value).toEqual([]);
    expect(input.active.value).toBe(-1);
  });

  it("keeps the typed text", async () => {
    const { input } = setup();
    await typeFound(input, "Sal", SALAMI, SALZ);

    input.close();

    expect(input.query.value).toBe("Sal");
  });

  it("Enter after Escape takes over nothing", async () => {
    const { input, onSelect } = setup();
    await typeFound(input, "Sal", SALAMI, SALZ);

    input.close();
    input.confirm();

    expect(onSelect).not.toHaveBeenCalled();
  });

  it("a search still pending does not reopen the list", async () => {
    const { input } = setup();
    await typeFound(input, "Sal", SALAMI, SALZ);

    typePending(input, "Salz", SALZ);
    input.close();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);

    expect(input.suggestions.value).toEqual([]);
    expect(input.active.value).toBe(-1);
  });
});
