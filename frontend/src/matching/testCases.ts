// Test-only: reads data/test/matching-cases.csv and maps ingredient names to
// synthetic IDs. Contains no matching logic.
import csvText from "../../../data/test/matching-cases.csv?raw";
import type { MatchingRecipe } from "./matching";

export interface ExpectedResult {
  name: string;
  missingIngredients: string[];
}

export interface TestCase {
  id: string;
  description: string;
  reference: string;
  /** Case checks the filter "only fully matching recipes" (US-08). */
  onlyFullyMatching: boolean;
  recipes: MatchingRecipe[];
  pantry: Set<number>;
  expected: ExpectedResult[];
  /** Synthetic ingredient ID → ingredient name, to compare results readably. */
  ingredientName: Map<number, string>;
}

/** Splits CSV according to RFC 4180 (quotes, doubled "" inside a field). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);
  return rows;
}

/** Splits at a separator, but not inside parentheses. */
function splitOutsideParens(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const c of text) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === separator && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += c;
    }
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter((p) => p !== "");
}

/** "Reis (500 g)" → "Reis": quantities, hints and notes in parentheses do not count. */
function stripParens(text: string): string {
  return text.replace(/\(.*\)/, "").trim();
}

function isEmpty(field: string): boolean {
  const f = field.trim();
  return f === "" || f === "(leer)" || f === "(keine)";
}

/** "Name: A, B | Name: C" → [{name, ingredients}] */
function parseRecipes(
  field: string,
): { name: string; ingredients: string[] }[] {
  if (isEmpty(field)) return [];
  return splitOutsideParens(field, "|").map((entry) => {
    const colon = entry.indexOf(":");
    return {
      name: entry.slice(0, colon).trim(),
      ingredients: splitOutsideParens(entry.slice(colon + 1), ",").map(
        stripParens,
      ),
    };
  });
}

/** "A; B (note)" → [A, B] */
function parsePantry(field: string): string[] {
  if (isEmpty(field)) return [];
  return splitOutsideParens(field, ";").map(stripParens);
}

/** "Name: alles da | Name: 1 fehlt (A) | Name: 3 fehlen (A, B, C)" */
function parseExpected(field: string): ExpectedResult[] {
  if (isEmpty(field)) return [];
  return splitOutsideParens(field, "|").map((entry) => {
    const colon = entry.indexOf(":");
    const name = entry.slice(0, colon).trim();
    const rest = entry.slice(colon + 1).trim();
    if (rest === "alles da") return { name, missingIngredients: [] };
    const match = /^(\d+) fehl(?:t|en) \((.*)\)$/.exec(rest);
    if (!match) throw new Error(`Unknown format in "expected": ${rest}`);
    const missingIngredients = splitOutsideParens(match[2], ",");
    if (Number(match[1]) !== missingIngredients.length) {
      throw new Error(`Count does not match the list: ${rest}`);
    }
    return { name, missingIngredients };
  });
}

export function loadTestCases(): TestCase[] {
  const [header, ...rows] = parseCsv(csvText);
  const column = (n: string) => {
    const i = header.indexOf(n);
    if (i < 0) throw new Error(`Missing column: ${n}`);
    return i;
  };
  const col = {
    id: column("id"),
    description: column("description"),
    recipes: column("recipes"),
    pantry: column("pantry"),
    expected: column("expected"),
    reference: column("reference"),
  };

  return rows.map((r) => {
    const ingredientId = new Map<string, number>();
    const idFor = (name: string) => {
      if (!ingredientId.has(name))
        ingredientId.set(name, ingredientId.size + 1);
      return ingredientId.get(name)!;
    };
    const recipes = parseRecipes(r[col.recipes]).map((recipe, i) => ({
      recipeId: 100 + i,
      name: recipe.name,
      ingredientIds: recipe.ingredients.map(idFor),
    }));
    const pantry = new Set(parsePantry(r[col.pantry]).map(idFor));
    const ingredientName = new Map([...ingredientId].map(([n, id]) => [id, n]));
    const description = r[col.description];
    return {
      id: r[col.id],
      description,
      reference: r[col.reference],
      onlyFullyMatching: /nur vollständig passende/i.test(description),
      recipes,
      pantry,
      expected: parseExpected(r[col.expected]),
      ingredientName,
    };
  });
}
