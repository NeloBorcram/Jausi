# Datenmodell

> [!NOTE]
> Mit AI erarbeitet; Stand in [kursvorgaben.md](team/kursvorgaben.md#phase-2--architecture--design). Grundlage: [Begriffe](requirements.md#begriffe) und [Architektur](architecture.md). Typen technologieneutral; Schnittstellen in [api.md](api.md).

Das Modell enthält nur den MVP-Umfang aus [mvp.md](mvp.md). Bezeichner sind englisch wie im Code ([ADR-0006](adr/0006-sprache-im-code-und-mehrsprachigkeit.md)); Tabellen heißen in der Datenbank `account`, `ingredient`, `pantry_item`, `recipe` und `recipe_ingredient`. Vorrat und Rezeptarchiv sind keine eigenen Tabellen: Der Vorrat eines Kontos ist die Menge seiner Vorratseinträge, das Rezeptarchiv die Menge seiner Rezepte.

```mermaid
erDiagram
    ACCOUNT ||--o{ PANTRY_ITEM : "hat im Vorrat"
    INGREDIENT ||--o{ PANTRY_ITEM : "steht im Vorrat"
    ACCOUNT ||--o{ RECIPE : "besitzt im Archiv"
    RECIPE ||--|{ RECIPE_INGREDIENT : "verwendet (mind. 1)"
    INGREDIENT ||--o{ RECIPE_INGREDIENT : "wird verwendet in"

    ACCOUNT {
        ID id PK
        Text email UK "normalisiert gespeichert"
        Text passwordHash "nie Klartext"
    }
    INGREDIENT {
        ID id PK
        Text name UK "Zutatenkatalog, für alle Konten gleich"
        Text nameEn UK
    }
    PANTRY_ITEM {
        ID accountId PK, FK
        ID ingredientId PK, FK
    }
    RECIPE {
        ID id PK
        ID accountId FK
        Text name "wie eingegeben, Ränder gekürzt"
        Text normalizedName "UK zusammen mit accountId"
        Text instructions "Freitext, nicht leer"
    }
    RECIPE_INGREDIENT {
        ID recipeId PK, FK
        ID ingredientId PK, FK
        Text quantity "optional, Freitext"
    }
```

## Entitäten

**Konto** (`Account`) · FR-16, US-23, US-24, US-26, NFR-06

| Attribut | Typ | Schlüssel und Regeln |
| --- | --- | --- |
| id | ID | Primärschlüssel, vom Server vergeben |
| email | Text | Pflicht, gültige E-Mail-Adresse. Wird beim Registrieren und beim Anmelden gleich normalisiert: Leerzeichen am Rand entfernt, in Kleinbuchstaben. Gespeichert wird nur die normalisierte Form mit Unique-Schlüssel, also eindeutig ohne Beachtung der Groß-/Kleinschreibung (US-23 AK 2). |
| passwordHash | Text | Pflicht; gespeichert wird nur der Hash des Anmeldebausteins, nie das Passwort (NFR-06). Das Passwort hat mindestens 8 Zeichen; geprüft wird vor dem Hashen. |
| avatar | Text | Figurencode, `null` = Initiale. |

Weitere personenbezogene Daten fehlen (NFR-06). Sitzungen verwaltet der Anmeldebaustein des Frameworks.

**Löschen** eines Kontos (US-26) entfernt in einer Transaktion per Kaskade alle Vorratseinträge, Rezepte und Rezeptzutaten sowie alle Sitzungen des Kontos; der Katalog bleibt. Ausnahme von der [Modulregel](architecture.md#komponenten-und-verantwortlichkeiten), damit kein Rest bleibt. In Sicherungen des Hosting-Anbieters bleiben die Daten bis zum Ablauf der Aufbewahrungsfrist; das gehört in die Datenschutzerklärung (US-31).

**Zutat** (`Ingredient`, Zutatenkatalog) · FR-01, US-01, US-04, US-13

| Attribut | Typ | Schlüssel und Regeln |
| --- | --- | --- |
| id | ID | Primärschlüssel |
| name | Text | Pflicht, nicht leer, eindeutig ohne Beachtung der Groß-/Kleinschreibung und der Leerzeichen am Rand; genau eine Schreibweise je Zutat |
| nameEn | Text | Englisch, Regeln wie `name` |

Der Katalog gehört keinem Konto. Das Team pflegt ihn von Hand als Startdaten des Programms in [ingredients.csv](../data/seed/ingredients.csv); Nutzer können über die API nichts daran ändern. Regeln für neue Einträge: Bezeichnung wie im österreichischen Alltag (Erdäpfel, Topfen, aber Tomate), Singular außer bei üblichem Plural, nur unterscheiden, was beim Kochen nicht austauschbar ist. Für Entwicklung und Tests liegen unter [data/test](../data/test/) 24 Rezepte, ihre Rezeptzutaten und ein Vorrat für ein Testkonto mit der ID 1, je Tabelle eine CSV-Datei mit denselben Spalten wie hier; `normalizedName` berechnet die Anwendung beim Einspielen. Eine Zutat, die in einem Vorratseintrag oder einer Rezeptzutat vorkommt, darf nicht gelöscht werden (Fremdschlüssel ohne Kaskade); ein Rezept zu löschen lässt seine Zutaten im Katalog (US-19 AK 2).

**Zutatensynonym** (`IngredientSynonym`, über den MVP-Umfang hinaus, siehe [implementation.md](implementation.md#funktionen-über-den-mvp-umfang-hinaus))

| Attribut | Typ | Schlüssel und Regeln |
| --- | --- | --- |
| ingredientId | ID | Fremdschlüssel auf Zutat |
| language | Text | `de` oder `en` |
| term | Text | Zusätzlicher Suchbegriff, ohne Leerzeichen am Rand, je Sprache eindeutig ohne Beachtung der Groß-/Kleinschreibung. Die Suche zeigt immer den Katalognamen. |

Gepflegt in [ingredients.csv](../data/seed/ingredients.csv) wie der Katalog.

**Vorratseintrag** (`PantryItem`) · FR-02, US-01–03

| Attribut | Typ | Schlüssel und Regeln |
| --- | --- | --- |
| accountId | ID | Teil des Primärschlüssels, Fremdschlüssel auf Konto, Kaskade beim Löschen des Kontos |
| ingredientId | ID | Teil des Primärschlüssels, Fremdschlüssel auf Zutat |

Der zusammengesetzte Schlüssel stellt sicher, dass jede Zutat höchstens einmal im Vorrat steht (US-01 AK 2). Mengen gibt es bewusst nicht (Mengenvergleich außerhalb des MVP).

**Rezept** (`Recipe`) · FR-03, US-04–06, US-19

| Attribut | Typ | Schlüssel und Regeln |
| --- | --- | --- |
| id | ID | Primärschlüssel |
| accountId | ID | Fremdschlüssel auf Konto, Pflicht, Kaskade beim Löschen des Kontos |
| name | Text | Pflicht, nicht leer; gespeichert wie eingegeben, aber ohne Leerzeichen am Rand (Anzeige) |
| normalizedName | Text | Pflicht; vom Server aus `name` abgeleitet: ohne Leerzeichen am Rand, in Kleinbuchstaben. **Unique-Schlüssel auf (accountId, normalizedName)**: ein Rezeptname höchstens einmal je Konto, ohne Beachtung der Groß-/Kleinschreibung (US-04 AK 3). Wird bei jeder Namensänderung neu berechnet. |
| instructions | Text | Zubereitung: Pflicht, nicht leer und nicht nur Leerzeichen (Freitext) |
| servings | Ganzzahl | Optional: Portionen, 1–99 |
| preparationMinutes | Ganzzahl | Optional: Minuten, 1–1440 |

Ein Rezept hat **mindestens eine** Rezeptzutat (US-04 AK 2). Diese Regel prüft die Anwendung beim Speichern, weil eine Datenbank sie nicht einfach erzwingen kann. Anlegen und Bearbeiten speichern Rezept und Rezeptzutaten in einer Transaktion. Löschen entfernt seine Rezeptzutaten mit (Kaskade).

**Rezeptzutat** (`RecipeIngredient`) · FR-03, US-04, US-06

| Attribut | Typ | Schlüssel und Regeln |
| --- | --- | --- |
| recipeId | ID | Teil des Primärschlüssels, Fremdschlüssel auf Rezept, Kaskade beim Löschen des Rezepts |
| ingredientId | ID | Teil des Primärschlüssels, Fremdschlüssel auf Zutat |
| quantity | Text | Menge: optional, Freitext für Menge und Hinweise ([fachliche Regeln](requirements.md#fachliche-regeln)); zählt nicht fürs Matching (US-08 AK 2) |

Der zusammengesetzte Schlüssel stellt sicher, dass jede Zutat höchstens einmal in einem Rezept steht (US-04 AK 4).

**Matching** (FR-05, US-08, US-09) speichert nichts. Die Web-App berechnet die fehlenden Zutaten aus Rezeptzutaten und Vorratseinträgen des angemeldeten Kontos, online wie offline auf der lokalen Kopie (siehe [api.md](api.md#matching), [ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md)).

## Nach dem MVP (Should/Could)

Should- und Could-Stories außerhalb des MVP, hier nicht im Detail modelliert; so würden sie hineinpassen. Funktionen mit der Priorität „Später“ (nach dem Kurs) sind bewusst nicht berücksichtigt.

- **Einkaufsliste** (US-12, US-20, Could): eigene Entität wie Vorratseintrag, Konto × Zutat ohne Menge; Abhaken verschiebt den Eintrag in den Vorrat.
- **Notiz zum Vorrat** (US-33, Should): optionales Textattribut `note` am Vorratseintrag; zählt nicht fürs Matching.
- **Favorit** (US-11, Could): ein Ja/Nein-Attribut am Rezept.
- **Kategorie** (US-21, US-22, Could): eigene Entität je Konto; Rezept bekommt einen optionalen Verweis darauf, Zutaten eine Zuordnung Konto × Zutat, weil der Katalog für alle Konten gleich ist.
- **Eigene Zutaten** (US-17, US-18, Should): Zutat bekommt einen optionalen Verweis auf das anlegende Konto; leer bedeutet Katalog für alle. Die Eindeutigkeit gilt dann je Konto zusammen mit dem Katalog.
