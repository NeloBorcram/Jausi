import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import { errorText, i18n } from "../i18n";
import {
  useIngredientSuggestions,
  type Ingredient,
} from "./useIngredientSuggestions";

// US-13 (issue #4): suggestions while typing, against a mocked API client.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const REIS: Ingredient = { id: 108, name: "Reis" };
const EIS: Ingredient = { id: 900, name: "Eis" };
const RISOTTOREIS: Ingredient = { id: 109, name: "Risottoreis" };

function answer(result: ApiResult<Ingredient[]>): void {
  requestMock.mockResolvedValueOnce(result as never);
}

function found(...ingredients: Ingredient[]): void {
  answer({ ok: true, data: ingredients });
}

function setup() {
  const onSelect = vi.fn<(ingredient: Ingredient) => void>();
  return { onSelect, input: useIngredientSuggestions({ onSelect }) };
}

/** Pause after the last keystroke before a search is sent. */
const DEBOUNCE_MS = 150;

beforeEach(() => {
  vi.useFakeTimers();
  requestMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Types the text and lets the debounce pass, so the search has been sent and answered. */
async function type(
  input: ReturnType<typeof useIngredientSuggestions>,
  text: string,
): Promise<void> {
  const done = input.update(text);
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  await done;
}

describe("ingredient suggestions: typing", () => {
  it("AK 1: asks the catalog for the typed text and shows its suggestions", async () => {
    const { input, onSelect } = setup();
    found(REIS, RISOTTOREIS);

    await type(input, "RE");

    expect(requestMock).toHaveBeenCalledWith("get", "/ingredients", {
      query: { search: "RE" },
    });
    expect(input.query.value).toBe("RE");
    expect(input.suggestions.value).toEqual([REIS, RISOTTOREIS]);
    expect(input.notInCatalog.value).toBe(false);
    expect(input.failure.value).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("AK 3: keeps the alphabetical order the API returns", async () => {
    const { input } = setup();
    found(EIS, REIS);

    await type(input, "eis");

    expect(input.suggestions.value.map((i) => i.name)).toEqual(["Eis", "Reis"]);
  });

  it("shows no suggestions and asks nothing for an empty input", async () => {
    const { input } = setup();
    found(REIS);
    await type(input, "re");

    await type(input, "  ");

    expect(requestMock).toHaveBeenCalledTimes(1);
    expect(input.suggestions.value).toEqual([]);
    expect(input.notInCatalog.value).toBe(false);
  });

  it("ignores an older answer that arrives after a newer one", async () => {
    const { input } = setup();
    let answerOld: (result: ApiResult<Ingredient[]>) => void = () => {};
    requestMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerOld = resolve as never;
        }),
    );
    // The first search is sent after the debounce and stays unanswered.
    const older = input.update("r");
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    found(REIS);
    await type(input, "reis");

    answerOld({ ok: true, data: [RISOTTOREIS] });
    await older;

    expect(input.query.value).toBe("reis");
    expect(input.suggestions.value).toEqual([REIS]);
  });
});

describe("ingredient suggestions: choosing", () => {
  it("AK 2: takes over the chosen catalog ingredient without creating one", async () => {
    const { input, onSelect } = setup();
    found(REIS, RISOTTOREIS);
    await type(input, "RE");

    input.select(REIS);

    expect(onSelect).toHaveBeenCalledExactlyOnceWith({ id: 108, name: "Reis" });
    expect(input.query.value).toBe("");
    expect(input.suggestions.value).toEqual([]);
    // Only the search request: no ingredient is created (catalog is fixed).
    expect(requestMock).toHaveBeenCalledTimes(1);
    expect(requestMock).toHaveBeenCalledWith("get", "/ingredients", {
      query: { search: "RE" },
    });
  });

  it("AK 2: Enter takes over the suggestion whose name equals the input", async () => {
    const { input, onSelect } = setup();
    found(REIS, RISOTTOREIS);
    await type(input, "reis");

    input.confirm();

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(REIS);
    expect(requestMock).toHaveBeenCalledTimes(1);
  });

  it("Enter takes over the pre-selected first suggestion while the input only partly matches", async () => {
    const { input, onSelect } = setup();
    found(REIS, RISOTTOREIS);
    await type(input, "RE");

    input.confirm();

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(REIS);
    expect(requestMock).toHaveBeenCalledTimes(1);
  });
});

describe("ingredient suggestions: no match", () => {
  it("AK 4: shows the hint and takes over nothing", async () => {
    const { input, onSelect } = setup();
    found();

    await type(input, "Xyz");
    input.confirm();

    expect(input.suggestions.value).toEqual([]);
    expect(input.notInCatalog.value).toBe(true);
    expect(input.failure.value).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
    expect(requestMock).toHaveBeenCalledTimes(1);
  });

  it("AK 4: the hint reads 'Zutat nicht im Katalog'", () => {
    expect(i18n.global.te("ingredients.notInCatalog")).toBe(true);
    expect(i18n.global.t("ingredients.notInCatalog")).toBe(
      "Zutat nicht im Katalog",
    );
  });

  it("hides the hint again once the input matches", async () => {
    const { input } = setup();
    found();
    await type(input, "Xyz");
    found(REIS);

    await type(input, "Reis");

    expect(input.notInCatalog.value).toBe(false);
    expect(input.suggestions.value).toEqual([REIS]);
  });
});

describe("ingredient suggestions: failures", () => {
  it("reports offline without claiming the ingredient is missing", async () => {
    const { input, onSelect } = setup();
    answer({ ok: false, kind: "offline" });

    await type(input, "Reis");

    expect(input.failure.value).toEqual({ kind: "offline" });
    expect(errorText(input.failure.value!)).toBe("Keine Internetverbindung");
    expect(input.notInCatalog.value).toBe(false);
    expect(input.suggestions.value).toEqual([]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("reports the API error code", async () => {
    const { input } = setup();
    answer({
      ok: false,
      kind: "error",
      status: 500,
      error: { code: "UNKNOWN", fields: [] },
    });

    await type(input, "Reis");

    expect(input.failure.value).toMatchObject({
      kind: "error",
      error: { code: "UNKNOWN" },
    });
    expect(errorText(input.failure.value!)).toBe(
      i18n.global.t("errors.code.UNKNOWN"),
    );
    expect(input.notInCatalog.value).toBe(false);
  });

  it("clears the failure after the next successful search", async () => {
    const { input } = setup();
    answer({ ok: false, kind: "offline" });
    await type(input, "Reis");
    found(REIS);

    await type(input, "Reis");

    expect(input.failure.value).toBeNull();
    expect(input.suggestions.value).toEqual([REIS]);
  });
});
