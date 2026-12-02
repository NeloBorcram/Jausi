#!/usr/bin/env python3
"""Erzeugt V2__zutatenkatalog.sql aus data/startdaten/zutat.csv; Aufruf im Repository-Stamm: python3 scripts/generate-zutatenkatalog.py"""

import csv
from pathlib import Path

STAMM = Path(__file__).resolve().parent.parent
QUELLE = STAMM / "data" / "startdaten" / "zutat.csv"
ZIEL = STAMM / "backend" / "src" / "main" / "resources" / "db" / "migration" / "V2__zutatenkatalog.sql"


def sql_text(wert: str) -> str:
    return "'" + wert.replace("'", "''") + "'"


def main() -> None:
    with QUELLE.open(encoding="utf-8", newline="") as datei:
        zeilen = [(int(z["id"]), z["name"].strip()) for z in csv.DictReader(datei)]
    werte = ",\n".join(f"    ({zutat_id}, {sql_text(name)})" for zutat_id, name in zeilen)
    ZIEL.write_text(
        "-- Erzeugt von scripts/generate-zutatenkatalog.py aus data/startdaten/zutat.csv; nicht von Hand ändern.\n"
        f"insert into zutat (id, name) values\n{werte};\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"{len(zeilen)} Zutaten nach {ZIEL.relative_to(STAMM)} geschrieben")


if __name__ == "__main__":
    main()
