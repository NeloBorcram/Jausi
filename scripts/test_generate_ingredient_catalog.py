#!/usr/bin/env python3
"""Tests for scripts/generate-ingredient-catalog.py (issue #197, synonyms); run from the repository root:
python3 -m unittest scripts/test_generate_ingredient_catalog.py

Seed format in data/seed/ingredients.csv, one row per catalog ingredient:
    id,name,name_en,synonyms,synonyms_en
- synonyms: extra German search terms, synonyms_en: extra English ones.
- Several terms in one cell are separated by "|"; an empty cell means none.
- A term is trimmed, unique per language ignoring case, and never equal to a catalog name of the same language.
Example row: 2,Erdäpfel,Potatoes,Kartoffeln|Kartoffel,
The generator writes the synonyms into a new migration (file name contains "synonym"); V2 and the
English-name migration stay byte-identical, because applied migrations must not change."""

import csv
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "generate-ingredient-catalog.py"
SEED = ROOT / "data" / "seed" / "ingredients.csv"
MIGRATIONS = ROOT / "backend" / "src" / "main" / "resources" / "db" / "migration"
FIXED = ["V2__ingredient_catalog.sql", "V202612111200__ingredient_name_en.sql"]
CHRISTMAS = "V202612211200__ingredient_christmas.sql"
CHRISTMAS_NAMES = ["Sternanis", "Kardamom", "Lebkuchengewürz", "Apfelsaft", "Orangensaft", "Marzipan",
                   "Preiselbeeren", "Maroni", "Gans"]
EXAMPLES = {
    "Kartoffeln": "Erdäpfel",
    "Paradeiser": "Tomate",
    "Sahne": "Schlagobers",
    "Quark": "Topfen",
    "Hackfleisch": "Faschiertes",
    "Meerrettich": "Kren",
    "Aubergine": "Melanzani",
    "Brötchen": "Semmel",
}


def read_seed(path: Path = SEED) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def terms(cell: str | None) -> list[str]:
    return [term for term in (cell or "").split("|") if term.strip()]


class GeneratorRun:
    """Copies the generator, the seed and the migrations into a temporary repository and runs it there."""

    def __init__(self, seed_text: str | None = None) -> None:
        self.dir = tempfile.TemporaryDirectory()
        self.root = Path(self.dir.name)
        (self.root / "scripts").mkdir()
        shutil.copy(SCRIPT, self.root / "scripts" / SCRIPT.name)
        (self.root / "data" / "seed").mkdir(parents=True)
        seed = self.root / "data" / "seed" / "ingredients.csv"
        if seed_text is None:
            shutil.copy(SEED, seed)
        else:
            seed.write_text(seed_text, encoding="utf-8", newline="")
        self.migrations = self.root / "backend" / "src" / "main" / "resources" / "db" / "migration"
        shutil.copytree(MIGRATIONS, self.migrations)
        self.result = subprocess.run(
            [sys.executable, "-I", str(self.root / "scripts" / SCRIPT.name)],
            cwd=self.root, capture_output=True, text=True, encoding="utf-8",
        )

    def synonym_migrations(self) -> list[Path]:
        return sorted(self.migrations.glob("*synonym*.sql"))

    def synonym_sql(self) -> str:
        generated = self.synonym_migrations()
        if len(generated) != 1:
            raise AssertionError(f"expected one synonym migration, found {[p.name for p in generated]}")
        return generated[0].read_text(encoding="utf-8")

    def close(self) -> None:
        self.dir.cleanup()


def seed_with(extra_rows: dict[str, tuple[str, str]]) -> str:
    """The seed text with the given synonyms (by German name) replaced; all other rows unchanged."""
    rows = read_seed()
    fields = ["id", "name", "name_en", "synonyms", "synonyms_en"]
    lines = [",".join(fields)]
    for row in rows:
        german, english = extra_rows.get(row["name"], (row.get("synonyms") or "", row.get("synonyms_en") or ""))
        values = [row["id"], row["name"], row["name_en"], german, english]
        lines.append(",".join('"' + v.replace('"', '""') + '"' if "," in v or '"' in v else v for v in values))
    return "\n".join(lines) + "\n"


class SeedFormatTest(unittest.TestCase):
    def test_seed_has_synonym_columns(self) -> None:
        with SEED.open(encoding="utf-8", newline="") as file:
            header = next(csv.reader(file))
        self.assertEqual(header, ["id", "name", "name_en", "synonyms", "synonyms_en"])

    def test_seed_contains_the_examples_from_the_issue(self) -> None:
        by_name = {row["name"]: terms(row.get("synonyms")) for row in read_seed()}
        for synonym, name in EXAMPLES.items():
            self.assertIn(synonym, by_name[name], f"{synonym} -> {name}")

    def test_terms_are_trimmed_unique_and_not_a_catalog_name(self) -> None:
        rows = read_seed()
        for column, name_column in (("synonyms", "name"), ("synonyms_en", "name_en")):
            names = {row[name_column].lower() for row in rows}
            seen: set[str] = set()
            for row in rows:
                for term in terms(row.get(column)):
                    self.assertEqual(term, term.strip(), f"{column} of id {row['id']}")
                    self.assertNotIn(term.lower(), names, f"{column} {term} is a catalog name")
                    self.assertNotIn(term.lower(), seen, f"{column} {term} appears twice")
                    seen.add(term.lower())


class GeneratorTest(unittest.TestCase):
    def test_seed_contains_the_christmas_ingredients_after_the_first_218(self) -> None:
        by_name = {row["name"]: int(row["id"]) for row in read_seed()}
        for name in CHRISTMAS_NAMES:
            self.assertGreater(by_name[name], 218, name)
        self.assertNotIn("Wasser", by_name)

    def test_christmas_migration_is_up_to_date_and_holds_only_new_ingredients(self) -> None:
        run = GeneratorRun()
        try:
            self.assertEqual(run.result.returncode, 0, run.result.stderr)
            self.assertEqual((run.migrations / CHRISTMAS).read_bytes(), (MIGRATIONS / CHRISTMAS).read_bytes())
            sql = (MIGRATIONS / CHRISTMAS).read_text(encoding="utf-8")
            for name in CHRISTMAS_NAMES:
                self.assertIn(f"'{name}'", sql)
            self.assertNotIn("'Tomate'", sql)
        finally:
            run.close()

    def test_generator_writes_a_synonym_migration_and_keeps_applied_migrations(self) -> None:
        run = GeneratorRun()
        try:
            self.assertEqual(run.result.returncode, 0, run.result.stderr)
            for name in FIXED:
                self.assertEqual((run.migrations / name).read_bytes(), (MIGRATIONS / name).read_bytes(), name)
            generated = run.synonym_migrations()
            self.assertEqual(len(generated), 1, [p.name for p in generated])
            sql = generated[0].read_text(encoding="utf-8")
            self.assertTrue(sql.startswith("-- Generated by scripts/generate-ingredient-catalog.py"), sql[:80])
            for synonym in EXAMPLES:
                self.assertIn(f"'{synonym}'", sql)
        finally:
            run.close()

    def test_committed_synonym_migration_is_up_to_date(self) -> None:
        run = GeneratorRun()
        try:
            self.assertEqual(run.result.returncode, 0, run.result.stderr)
            generated = run.synonym_migrations()
            self.assertEqual(len(generated), 1, [p.name for p in generated])
            committed = MIGRATIONS / generated[0].name
            self.assertTrue(committed.exists(), f"{committed.name} is not committed")
            self.assertEqual(generated[0].read_bytes(), committed.read_bytes())
        finally:
            run.close()

    def test_new_synonym_needs_only_a_seed_change(self) -> None:
        run = GeneratorRun(seed_with({"Erdäpfel": ("Kartoffeln|Grundbirne", "")}))
        try:
            self.assertEqual(run.result.returncode, 0, run.result.stderr)
            self.assertIn("'Grundbirne'", run.synonym_sql())
        finally:
            run.close()

    def test_quotes_in_synonyms_are_escaped(self) -> None:
        run = GeneratorRun(seed_with({"Erdäpfel": ("Kartoffeln|O'Brien-Kartoffel", "")}))
        try:
            self.assertEqual(run.result.returncode, 0, run.result.stderr)
            self.assertIn("'O''Brien-Kartoffel'", run.synonym_sql())
        finally:
            run.close()

    def test_generator_rejects_invalid_synonyms(self) -> None:
        cases = {
            "catalog name as synonym": {"Erdäpfel": ("Tomate", "")},
            "same synonym twice": {"Erdäpfel": ("Knolle", ""), "Süßkartoffel": ("knolle", "")},
            "untrimmed synonym": {"Erdäpfel": (" Kartoffeln", "")},
        }
        for label, rows in cases.items():
            with self.subTest(label):
                run = GeneratorRun(seed_with(rows))
                try:
                    self.assertNotEqual(run.result.returncode, 0, label)
                    self.assertTrue(run.result.stderr.strip(), f"{label}: error message expected")
                finally:
                    run.close()


if __name__ == "__main__":
    unittest.main()
