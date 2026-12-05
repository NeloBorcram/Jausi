import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import {
  useIngredientSuggestions,
  type Ingredient,
} from "./useIngredientSuggestions";

// UX findings 8 and 9: keyboard selection and feedback of the ingredient input.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);
const REIS: Ingredient = { id: 108, name: "Reis" };
const RISOTTOREIS: Ingredient = { id: 109, name: "Risottoreis" };
const REISMEHL: Ingredient = { id: 110, name: "Reismehl" };
const DEBOUNCE_MS = 150;

beforeEach(() => {
  vi.useFakeTimers();
  requestMock.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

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

function setup() {
  const onSelect = vi.fn<(ingredient: Ingredient) => void>();
  return { onSelect, input: useIngredientSuggestions({ onSelect }) };
}

describe("preselection and keys", () => {
  it("pre-selects the first suggestion, so Enter takes it over", async () => {
    const { input, onSelect } = setup();
    await typeFound(input, "re", RISOTTOREIS, REIS);

    expect(input.active.value).toBe(0);
    input.confirm();

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(RISOTTOREIS);
  });

  it("has no selection without suggestions and Enter takes over nothing", async () => {
    const { input, onSelect } = setup();
    await typeFound(input, "xyz");

    expect(input.active.value).toBe(-1);
    input.confirm();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("arrow keys move the selection and wrap around", async () => {
    const { input, onSelect } = setup();
    await typeFound(input, "re", REIS, RISOTTOREIS, REISMEHL);

    input.move(1);
    expect(input.active.value).toBe(1);
    input.move(1);
    input.move(1);
    expect(input.active.value).toBe(0);
    input.move(-1);
    expect(input.active.value).toBe(2);

    input.confirm();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(REISMEHL);
  });

  it("a new search resets the selection to the first suggestion", async () => {
    const { input } = setup();
    await typeFound(input, "re", REIS, RISOTTOREIS);
    input.move(1);

    await typeFound(input, "ris", RISOTTOREIS);

    expect(input.active.value).toBe(0);
  });

  it("shows every suggestion, in the order of the API", async () => {
    const { input } = setup();
    const many = Array.from({ length: 25 }, (_, i) => ({
      id: i + 1,
      name: `Reis ${i}`,
    }));

    await typeFound(input, "reis", ...many);

    expect(input.suggestions.value).toEqual(many);
    input.move(-1);
    expect(input.active.value).toBe(24);
  });
});

describe("after Escape", () => {
  it("ArrowDown opens the list for the kept text again", async () => {
    const { input } = setup();
    await typeFound(input, "re", REIS, RISOTTOREIS);
    input.close();
    expect(input.suggestions.value).toEqual([]);
    requestMock.mockResolvedValue({
      ok: true,
      data: [REIS, RISOTTOREIS],
    } as never);

    input.move(1);
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);

    expect(input.query.value).toBe("re");
    expect(input.suggestions.value).toEqual([REIS, RISOTTOREIS]);
    expect(input.active.value).toBe(0);
  });
});

describe("after choosing", () => {
  it("clears the text and the suggestions so the next ingredient can be typed", async () => {
    const { input, onSelect } = setup();
    await typeFound(input, "re", REIS, RISOTTOREIS);

    input.select(REIS);

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(REIS);
    expect(input.query.value).toBe("");
    expect(input.suggestions.value).toEqual([]);
    expect(input.active.value).toBe(-1);
  });

  it("clears the text after Enter as well", async () => {
    const { input } = setup();
    await typeFound(input, "re", REIS);

    input.confirm();

    expect(input.query.value).toBe("");
  });
});
