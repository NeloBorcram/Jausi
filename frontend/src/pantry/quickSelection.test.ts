import { describe, expect, it, vi } from "vitest";
import { quickCandidates, saveQuickSelection } from "./quickSelection";

const tomato = { id: 1, name: "Tomate" };
const egg = { id: 71, name: "Ei" };
const rice = { id: 108, name: "Reis" };
const unusual = { id: 11, name: "Melanzani" };
const catalog = [egg, unusual, rice, tomato];

describe("quick pantry selection", () => {
  it("uses only canonical catalog entries, excludes present and keeps used-up ingredients", () => {
    const present = [{ ingredientId: 71, name: "Ei", usedUp: false }];
    expect(quickCandidates(catalog, present, "", false)).toEqual([
      rice,
      tomato,
    ]);
    expect(
      quickCandidates(catalog, [{ ...present[0]!, usedUp: true }], "", true),
    ).toEqual(catalog);
    expect(quickCandidates(catalog, [], "  MELANZANI ", false)).toEqual([
      unusual,
    ]);
    expect(quickCandidates(catalog, [], "unknown", true)).toEqual([]);
  });
  it("does not write blocked selection or duplicate/present items", async () => {
    const save = vi.fn(async () => true);
    expect(
      await saveQuickSelection(
        [1, 1, 71, 999],
        catalog,
        () => false,
        () => false,
        save,
        vi.fn(),
      ),
    ).toBe(false);
    expect(save).not.toHaveBeenCalled();
    const done = vi.fn();
    expect(
      await saveQuickSelection(
        [1, 1, 71, 999],
        catalog,
        () => true,
        (id) => id === 71,
        save,
        done,
      ),
    ).toBe(true);
    expect(save).toHaveBeenCalledExactlyOnceWith(tomato);
    expect(done.mock.calls.flat()).toEqual([1, 71, 999]);
  });
  it("serially saves until failure and leaves failed and later IDs selected", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const done = vi.fn();
    expect(
      await saveQuickSelection(
        [1, 71, 108],
        catalog,
        () => true,
        () => false,
        save,
        done,
      ),
    ).toBe(false);
    expect(save.mock.calls.flat()).toEqual([tomato, egg]);
    expect(done.mock.calls.flat()).toEqual([1]);
  });
  it("rechecks the write guard before each request", async () => {
    const save = vi.fn(async () => true);
    const allowed = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
    const done = vi.fn();
    expect(
      await saveQuickSelection(
        [1, 71],
        catalog,
        allowed,
        () => false,
        save,
        done,
      ),
    ).toBe(false);
    expect(save).toHaveBeenCalledExactlyOnceWith(tomato);
    expect(done).toHaveBeenCalledExactlyOnceWith(1);
  });
});
