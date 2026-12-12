import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import {
  useIngredientSuggestions,
  type Ingredient,
} from "./useIngredientSuggestions";

// Synonym hint (follow-up of #197): the suggestions keep matchedSynonym as the API sends it.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

beforeEach(() => {
  vi.useFakeTimers();
  requestMock.mockReset();
});
afterEach(() => vi.useRealTimers());

async function typed(text: string, data: Ingredient[]) {
  requestMock.mockResolvedValueOnce({ ok: true, data } as ApiResult<
    Ingredient[]
  > as never);
  const input = useIngredientSuggestions({ onSelect: vi.fn() });
  const done = input.update(text);
  await vi.advanceTimersByTimeAsync(150);
  await done;
  return input;
}

describe("suggestions with a synonym hint", () => {
  it("keeps matchedSynonym on the suggestion and leaves other suggestions without it", async () => {
    const input = await typed("Quark", [
      { id: 77, name: "Topfen", matchedSynonym: "Quark" },
      { id: 1, name: "Quarkstrudel" },
    ]);
    expect(input.suggestions.value[0]?.matchedSynonym).toBe("Quark");
    expect("matchedSynonym" in input.suggestions.value[1]!).toBe(false);
  });

  it("hands the chosen suggestion over by id and catalog name", async () => {
    const onSelect = vi.fn();
    requestMock.mockResolvedValueOnce({
      ok: true,
      data: [{ id: 77, name: "Topfen", matchedSynonym: "Quark" }],
    } as never);
    const input = useIngredientSuggestions({ onSelect });
    const done = input.update("Quark");
    await vi.advanceTimersByTimeAsync(150);
    await done;
    input.select(input.suggestions.value[0]!);
    expect(onSelect.mock.calls[0]![0]).toMatchObject({
      id: 77,
      name: "Topfen",
    });
    expect(input.query.value).toBe("");
  });
});
