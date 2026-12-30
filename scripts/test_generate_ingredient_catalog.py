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
import hashlib
import re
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

    def test_everyday_ingredients_preserve_history_and_generate_only_new_rows(self) -> None:
        immutable = {'V2__ingredient_catalog.sql': 'a2c8f20acaaa9eef21e5b38ac272b0b83bbf73397cca3b1f6c651e15db7fb1b0', 'V202612111200__ingredient_name_en.sql': 'a3b27e7159a786648daed03d91ec03a538b5f001cbdab183ab4a2a001e9d1a19', 'V202612111300__ingredient_synonyms.sql': 'f5dbb38e5b9a8388699587860024119da791bd2162ddd5b3e99447c90e173522', 'V202612211200__ingredient_christmas.sql': 'bf3ba8fdc83a552a93a665b58c116101b31d3e6f3ae690b52e42fb9737715e78', 'V202612260900__ingredient_everyday.sql': '81b795e652dc05e121b8b3008f83f31ff61dddb8d8a3cebd656af9760b1f8546'}
        rows = read_seed()
        by_id = {int(row["id"]): row for row in rows}
        self.assertEqual(len(by_id), len(rows))
        self.assertEqual(set(by_id), set(range(1, 267)))
        self.assertEqual(by_id[228]["name"], "Haferdrink")
        self.assertIn("Hafermilch", terms(by_id[228]["synonyms"]))
        self.assertIn("Oat milk", terms(by_id[228]["synonyms_en"]))
        self.assertEqual(by_id[229]["name"], "Sojadrink")
        self.assertIn("Sojamilch", terms(by_id[229]["synonyms"]))
        self.assertIn("Soy milk", terms(by_id[229]["synonyms_en"]))
        self.assertEqual(by_id[238]["name"], "Sojafaschiertes")
        self.assertIn("Sojahack", terms(by_id[238]["synonyms"]))
        self.assertIn("Soy mince", terms(by_id[238]["synonyms_en"]))
        self.assertEqual(by_id[266]["name"], "Sojageschnetzeltes")
        self.assertEqual(by_id[266]["name_en"], "Soy strips")
        for name_column in ("name", "name_en"):
            names = [row[name_column].casefold() for row in rows]
            self.assertTrue(all(names))
            self.assertEqual(len(names), len(set(names)))
        run = GeneratorRun()
        try:
            self.assertEqual(run.result.returncode, 0, run.result.stderr)
            for name, digest in immutable.items():
                self.assertEqual(hashlib.sha256((MIGRATIONS / name).read_bytes()).hexdigest(), digest, name)
                self.assertEqual(hashlib.sha256((run.migrations / name).read_bytes()).hexdigest(), digest, name)
            target = "V202612260900__ingredient_everyday.sql"
            self.assertEqual((run.migrations / target).read_bytes(), (MIGRATIONS / target).read_bytes())
            sql = (run.migrations / target).read_text(encoding="utf-8")
            inserts = sql.split("insert into ingredient (id, name, name_en) values\n", 1)[1].split(";", 1)[0]
            self.assertEqual({int(x) for x in re.findall(r"\((\d+),", inserts)}, set(range(228, 266)))
            self.assertNotRegex(sql.lower(), r"\b(update|delete|alter|drop)\s")
            target = "V202612302311__ingredient_soy_strips.sql"
            self.assertEqual((run.migrations / target).read_bytes(), (MIGRATIONS / target).read_bytes())
            sql = (run.migrations / target).read_text(encoding="utf-8")
            inserts = sql.split("insert into ingredient (id, name, name_en) values\n", 1)[1].split(";", 1)[0]
            self.assertEqual({int(x) for x in re.findall(r"\((\d+),", inserts)}, {266})
            self.assertIn("(266, 'Sojageschnetzeltes', 'Soy strips')", inserts)
            self.assertNotRegex(sql.lower(), r"\b(update|delete|alter|drop)\s")
        finally:
            run.close()

    def test_generator_rejects_duplicate_ids_and_bilingual_canonical_names(self) -> None:
        base = SEED.read_text(encoding="utf-8").rstrip() + "\n"
        for row in ("1,Testzutat,Test ingredient,,", "999,tomate,Test ingredient,,", "999,Testzutat,tomato,,"):
            with self.subTest(row):
                run = GeneratorRun(base + row + "\n")
                try:
                    self.assertNotEqual(run.result.returncode, 0)
                    self.assertTrue(run.result.stderr.strip())
                finally:
                    run.close()


if __name__ == "__main__":
    unittest.main()
