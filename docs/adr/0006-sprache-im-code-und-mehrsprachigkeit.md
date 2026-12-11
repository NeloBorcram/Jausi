---
status: "angenommen"
datum: "2026-12-03"
entscheidende: ["Roger"]
einbezogen: []
informiert: ["Manuela", "Alex", "Manuel"]
---

# ADR-0006: Englisch im Code, Oberfläche mehrsprachig vorbereitet

## Kontext und Fragestellung

Roger fiel am 02.12.2026 auf, dass der Code viele deutsche Bezeichner enthält, etwa `berechneMatching` oder `/api/vorrat`. Beschlossen war das nie: [AGENTS.md](../../AGENTS.md) regelte nur, dass die Dokumentation deutsch ist. Die AI übernahm die deutschen Fachbegriffe aus Doku und API-Vertrag und setzte sie in Bezeichner um, ohne nachzufragen.

Zu klären ist, in welcher Sprache Code und Kommentare stehen und wie die Oberfläche weitere Sprachen aufnehmen kann. Nicht Teil der Entscheidung: die Sprache der Projektdokumentation (bleibt Deutsch) und Übersetzungen über Deutsch hinaus im MVP.

## Entscheidungskriterien

- Code ist für Werkzeuge, Bibliotheken und spätere Mitwirkende ohne Deutschkenntnisse lesbar.
- Fachbegriffe sind in Anforderungen und Code eindeutig zugeordnet (Glossar).
- Eine weitere Sprache braucht nur neue Übersetzungsdateien, keine Codeänderung.
- Wenig Aufwand, solange kaum Code gemergt ist.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Deutsche Fachbegriffe im Code, Technik englisch | Gleiche Wörter in Doku und Code | Mischformen, Umlaute umschreiben, für andere schwer lesbar |
| **Code und Kommentare englisch, Texte der Oberfläche in Sprachdateien** | Branchenüblich; Mehrsprachigkeit ist eingebaut | Glossar braucht eine Zuordnung Deutsch–Englisch |
| Alles englisch, auch die Doku | Einheitlich | Widerspricht der Kursabgabe auf Deutsch; viel Aufwand |

## Entscheidung und Begründung

**Code und Kommentare englisch, Dokumentation deutsch.** Bezeichner, API-Pfade und -Felder, Datenbanktabellen, Dateinamen im Code, Commit-Nachrichten im Code-Bereich und Kommentare sind englisch. Die englischen Namen der Fachbegriffe stehen im [Glossar](../requirements.md#begriffe).

**Oberfläche auf Deutsch und Englisch:**
- Die Oberfläche holt alle Texte über `vue-i18n` aus Sprachdateien unter `frontend/src/i18n/` (`de.json`, `en.json`); Schlüssel sind englisch. Eine neue Sprache ist eine neue Datei.
- Startsprache: die gespeicherte Wahl, sonst die erste unterstützte Browsersprache, sonst Deutsch. Der Umschalter „Deutsch | English“ steht unter dem Formular auf Anmelden und Registrieren; `<html lang>` wechselt mit (#180).
- Die API liefert keine Texte für Nutzer, nur Codes: Fehlercode, Feld und Grund ([openapi.yaml](../../api/openapi.yaml)). Die Oberfläche übersetzt sie.
- Datum und Zahlen formatiert die Oberfläche mit `Intl` nach der gewählten Sprache.
- Der Zutatenkatalog ist zweisprachig: Jede Zutat hat neben `name` den englischen Namen in der Spalte `name_en`, gepflegt in [ingredients.csv](../../data/seed/ingredients.csv). Eine Übersetzungstabelle je Zutat lohnt sich für zwei Sprachen und rund 220 Einträge nicht; eine dritte Sprache wäre eine weitere Spalte.
- Die Oberfläche schickt ihre Sprache als `Accept-Language`. Die API liefert Zutatennamen, Suche und Sortierung in dieser Sprache, sonst Deutsch, und antwortet mit `Content-Language` und `Vary: Accept-Language`. Rezeptnamen und Anleitungen bleiben, wie eingegeben.
- Datenschutzerklärung und Impressum liegen je Sprache als eigene Datei (`privacy.en.md`, `imprint.en.md`). **Beide Fassungen müssen vor einer echten Veröffentlichung von einer Rechtsexpertin oder einem Rechtsexperten geprüft und freigegeben werden** ([Implementierung](../implementation.md#azure-und-releases)).

## Folgen

- API-Vertrag, Datenmodell, Testdaten-Spalten und die Pakete F1 bis F4 werden vor dem Merge auf englische Namen umgestellt (#16, #24, #25, #26).
- F2 (#24) richtet `vue-i18n` ein; jede Story legt ihre Texte in der deutschen Sprachdatei ab.
- Die Akzeptanzkriterien bleiben deutsch; ihre Hinweistexte sind die deutschen Übersetzungen.
- Das Glossar bekommt die Spalte „Im Code“; „Nicht verwenden“ gilt für deutschen Text.

## Bestätigung

Geplant: Im Code gibt es keine deutschen Bezeichner außer in Testdaten und Sprachdateien. Tests der Oberfläche prüfen, dass jede verwendete Textstelle in der deutschen Sprachdatei steht und `en.json` dieselben Schlüssel, Platzhalter und Pluralformen hat. Ein E2E-Test prüft den Umschalter.

## Erneute Prüfung und Referenzen

Neu bewerten, wenn eine dritte Sprache kommt oder sich das Team ändert. [vue-i18n](https://vue-i18n.intlify.dev/), [ADR-0005](0005-offline-lesen-und-matching-im-client.md).
