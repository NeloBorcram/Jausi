import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import {
  useIngredientSuggestions,
  type Ingredient,
} from "./useIngredientSuggestions";

// US-13 audit: rapid typing sends one request.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);
const REIS: Ingredient = { id: 108, name: "Reis" };

beforeEach(() => {
  vi.useFakeTimers();
  requestMock.mockReset();
  requestMock.mockResolvedValue({ ok: true, data: [REIS] } as never);
});

afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  return useIngredientSuggestions({ onSelect: vi.fn() });
}

describe("ingredient suggestions: debounce (150 ms)", () => {
  it("sends one request for rapid typing, with the last text", async () => {
    const input = setup();

    void input.update("r");
    await vi.advanceTimersByTimeAsync(50);
    void input.update("re");
    await vi.advanceTimersByTimeAsync(50);
    void input.update("rei");
    expect(requestMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(200);

    expect(requestMock).toHaveBeenCalledTimes(1);
    expect(requestMock).toHaveBeenCalledWith("get", "/ingredients", {
      query: { search: "rei" },
    });
    expect(input.suggestions.value).toEqual([REIS]);
  });

  it("an empty text clears at once and cancels the pending request", async () => {
    const input = setup();
    input.suggestions.value = [REIS];

    void input.update("re");
    await vi.advanceTimersByTimeAsync(50);
    void input.update("");

    expect(input.suggestions.value).toEqual([]);
    expect(input.notInCatalog.value).toBe(false);

    await vi.advanceTimersByTimeAsync(500);
    expect(requestMock).not.toHaveBeenCalled();
  });
});

describe("ingredient suggestions: cancel", () => {
  it("after cancel() a pending debounced search sends nothing", async () => {
    const input = setup();

    void input.update("re");
    await vi.advanceTimersByTimeAsync(50);
    input.cancel();
    await vi.advanceTimersByTimeAsync(500);

    expect(requestMock).not.toHaveBeenCalled();
  });
});
