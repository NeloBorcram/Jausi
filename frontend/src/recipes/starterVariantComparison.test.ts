import { describe, expect, it } from "vitest";
import { compareStarterVariant, starterCatalog } from "./starterCatalog";

describe("explicit curated recipe comparison", () => {
  const source = "spinach-omelette";
  const variant = "spinach-tofu-scramble";
  it("only offers curated forward links", () => {
    expect(compareStarterVariant(source, variant, "en")).toBeDefined();
    expect(compareStarterVariant(variant, source, "en")).toBeUndefined();
    expect(
      compareStarterVariant(source, "lentil-bolognese", "en"),
    ).toBeUndefined();
    expect(compareStarterVariant(null, variant, "en")).toBeUndefined();
  });
  it("compares localized complete alternatives by canonical ingredient identifiers", () => {
    const result = compareStarterVariant(source, variant, "en")!;
    expect(result.source.id).toBe(source);
    expect(result.variant.id).toBe(variant);
    const original = new Set(
      result.source.ingredients.map((i) => i.ingredientId),
    );
    const replacement = new Set(
      result.variant.ingredients.map((i) => i.ingredientId),
    );
    expect(result.removed.map((i) => i.ingredientId)).toEqual(
      [...original].filter((id) => !replacement.has(id)),
    );
    expect(result.added.map((i) => i.ingredientId)).toEqual(
      [...replacement].filter((id) => !original.has(id)),
    );
    expect(result.added.length).toBeGreaterThan(0);
    expect(result.removed.length).toBeGreaterThan(0);
    expect(compareStarterVariant(source, variant, "de")?.variant.name).not.toBe(
      result.variant.name,
    );
  });
  it("distinguishes an unknown pantry from a known empty or complete one", () => {
    const missing = compareStarterVariant(source, variant, "en")!;
    expect(missing.sourceMissingCount).toBeNull();
    expect(missing.variantMissingCount).toBeNull();
    const empty = compareStarterVariant(source, variant, "en", new Set())!;
    expect(empty.variantMissingCount).toBe(
      new Set(empty.variant.ingredients.map((i) => i.ingredientId)).size,
    );
    const all = new Set(empty.variant.ingredients.map((i) => i.ingredientId));
    expect(
      compareStarterVariant(source, variant, "en", all)?.variantMissingCount,
    ).toBe(0);
  });
  it("keeps comparison copies separate from the catalogue", () => {
    const first = compareStarterVariant(source, variant, "en")!;
    first.variant.ingredients[0].name = "Modified";
    expect(
      starterCatalog("en").find((r) => r.id === variant)?.ingredients[0].name,
    ).not.toBe("Modified");
  });
});
