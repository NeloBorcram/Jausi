---
status: "vorgeschlagen"
datum: "2026-12-27"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0037: Private Kopien redaktioneller Beispielrezepte

**Kurzfassung:** Die eigene Sammlung bleibt der Ausgangspunkt für den Alltag; der Beispielkatalog wird nie durch persönliche Änderungen überschrieben.

## Kontext

[Story #616](https://github.com/NeloBorcram/Jausi/issues/616) und [ADR-0022](0022-redaktionelle-kataloge.md). Beispielrezepte sind bisher über ein vorbefülltes Bearbeitungsformular übernehmbar. Beim Kochen und Einkaufen fehlt ein dauerhafter Bezug zur eigenen Sammlung.

## Optionen

| Option | Bewertung |
| --- | --- |
| Immer neue Kopie erzeugen | Einfach, aber Duplikate bei wiederholter Verwendung |
| Original direkt bearbeiten | Verletzt die Trennung von redaktionellem Katalog und privaten Rezepten |
| Private Kopie mit Herkunft | Wiederverwendbar, unabhängig und kontogebunden |

## Empfehlung

Jedes Konto kann je Katalogschlüssel eine private Kopie anlegen. Ein optionaler Herkunftsschlüssel und eine eindeutige Datenbankregel sichern wiederholbare Übernahmen. Die Sitzung bestimmt das Konto. Die Übernahme nutzt die vorhandene Rezeptvalidierung und speichert nur private Daten. Die gewählte Variante erhält ihren eigenen Schlüssel. Temporär skalierte Portionen ändern das Originalrezept nicht.

Eine freiwillige Kontoeinstellung bestimmt, ob bei Koch- oder Einkaufsstart gefragt, automatisch übernommen oder ohne Kopie fortgefahren wird. Die explizite Übernahme bleibt möglich. Das eigene Rezeptarchiv steht vor dem Beispielkatalog, sobald es eigene Rezepte enthält.

## Bestätigung

API-Tests prüfen Wiederholung, Kontotrennung, Bearbeiten und Löschen. UI-Tests prüfen den Einstieg, die Auswahl, die laufende Mahlzeit und den unveränderten Katalog. Keine automatische Veröffentlichung. Neue Funktionen bleiben getrennt vom Kurs-MVP.
