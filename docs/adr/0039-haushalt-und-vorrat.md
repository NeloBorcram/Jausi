---
status: "vorgeschlagen"
datum: "2026-12-28"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0039: Freiwillige Haushalte und getrennte Vorräte

## Kontext und Fragestellung

Listenfreigaben aus [ADR-0033](0033-einkaufsplanung-beta.md) betreffen einzelne Listen. Für #318 soll ein Haushalt dauerhaft bestehen und einen gemeinsamen Vorrat erhalten. Das ist eine beauftragte Beta-Erweiterung außerhalb des Kurs-MVP.

## Entscheidungskriterien

- Persönliche Daten bleiben privat; Mitgliedschaft und Einladungen sind widerrufbar.
- Keine zusätzlichen Dienste, keine Mengenbuchung und keine gemeinsam genutzten Offline-Kopien.
- Bestehende Clients und Listenfreigaben bleiben kompatibel.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Persönlichen Vorrat eines Kontos freigeben | Wenige Tabellen | Unklare Datenhoheit, Vermischung privater und gemeinsamer Daten |
| Eigenständiger Haushalt mit separatem Vorrat | Eindeutige Mitgliedschaft, getrennte Daten | Zusätzliche Schnittstelle und Autorisierung |
| Ein Haushalt je freigegebener Einkaufsliste | Kein eigener Haushalt nötig | Unterschiedliche Mitglieder, keine dauerhafte gemeinsame Vorratsidentität |

## Entscheidung und Begründung

Vorgeschlagen ist ein Haushalt je Konto, mit einem verantwortlichen Eigentümer. Mitglieder treten per einmaliger Einladung bei. Der Eigentümer benennt den Haushalt um, verwaltet Mitglieder und kann ihn auflösen. Mitglieder können austreten.

Der gemeinsame Vorrat ist ab zwei Mitgliedern verfügbar. Persönliche Vorräte werden weder kopiert noch zusammengeführt. Listenfreigaben bleiben bewusst einzeln; ein Einkauf kann ausdrücklich in den gemeinsamen Vorrat gebucht werden. Wiederverwendbare Listen bleiben nach einer Bestätigung offen.

## Folgen

- Das bestehende Flag `household` schützt Haushalt, Mitglieder und gemeinsamen Vorrat serverseitig. Im ausgeschalteten Zustand bleiben Daten erhalten.
- Einladungscodes sind gehasht, einmalig und 24 Stunden gültig. Austritt und Entfernung widerrufen den Haushaltszugriff, aber nicht separat erteilte Listenfreigaben.
- Erneute Mitglieder sehen den bestehenden gemeinsamen Vorrat. Auflösung oder Kontolöschung des Eigentümers löscht den Haushalt; persönliche Daten anderer Konten bleiben erhalten.
- Offline und Rezeptmatching verwenden weiterhin den persönlichen Vorrat. Ein gemeinsamer Abgleich benötigt eine eigene Entscheidung zur sicheren Synchronisierung.

## Bestätigung

Integrationstests prüfen Beitritt, Rollen, Widerruf, Isolation, Feature-Flag und bestätigte Einkäufe. UI-Tests prüfen die prominente gemeinsame Ansicht und persönliche Alternative.

## Erneute Prüfung und Referenzen

Bei mehreren Haushalten, Eigentümerwechsel, automatischer Listenfreigabe oder gemeinsamem Offline-Matching neu bewerten. Siehe [Einkaufsplanung](../team/einkaufsplanung.md).
