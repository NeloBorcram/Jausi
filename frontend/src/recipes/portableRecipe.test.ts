import { describe, expect, it } from "vitest";
import {
  parsePortableRecipe,
  portableTemplate,
  withMapping,
} from "./portableRecipe";

describe("portable recipe import", () => {
  it("uses the current version and a localized template", () => {
    expect(portableTemplate("de").schemaVersion).toBe("1.0");
    expect(portableTemplate("en").ingredients[0]?.name).toBe("Rice");
  });
  it("rejects malformed, arrays and oversized JSON", () => {
    expect(() => parsePortableRecipe("[]")).toThrow();
    expect(() => parsePortableRecipe("{")).toThrow();
    expect(() => parsePortableRecipe(" ".repeat(262145))).toThrow();
  });
  it("maps a single ingredient without changing the source", () => {
    const original = portableTemplate("de");
    const mapped = withMapping(original, 0, 108);
    expect(mapped.ingredients[0]?.ingredientId).toBe(108);
    expect(original.ingredients[0]?.ingredientId).toBeUndefined();
  });
});

describe("schema contract", () => {
  it("uses the same portable schema for downloads and MCP", async () => {
    const { readFileSync } = await import("node:fs");
    const { parse } = await import("yaml");
    const raw = readFileSync(
      new URL("../../public/schemas/recipe/v1.json", import.meta.url),
      "utf8",
    );
    const backend = readFileSync(
      new URL(
        "../../../backend/src/main/resources/recipes/portable-recipe-v1.json",
        import.meta.url,
      ),
      "utf8",
    );
    expect(JSON.parse(raw)).toEqual(JSON.parse(backend));
    const spec = parse(
      readFileSync(
        new URL("../../../api/openapi.yaml", import.meta.url),
        "utf8",
      ),
    );
    const { $schema, $id, title, ...portable } = JSON.parse(raw);
    expect($schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect($id).toContain("/schemas/recipe/v1.json");
    expect(title).toBe("Jausi Portable Recipe v1");
    expect(portable).toEqual(spec.components.schemas.PortableRecipe);
  });
});
