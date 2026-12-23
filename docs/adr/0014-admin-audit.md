---
status: "vorgeschlagen"
datum: "2026-12-23"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0014: Audit für Verwaltungsaktionen

## Kontext und Fragestellung

Die Administration benötigt nachvollziehbare Verwaltungsaktionen (#370). Das Audit muss private Rezept- und Vorratsdaten schützen (NFR-06).

## Entscheidungskriterien

- Keine Zugangsdaten, E-Mail-Adressen oder freien Texte in Ereignissen.
- Erfolgreiche Änderungen und ihr Audit werden in derselben Datenbanktransaktion gespeichert.
- Keine Lese- oder Schreibschnittstelle vor Freigabe der Rollenprüfung.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Anwendungslog | Einfach und bereits vorhanden | Keine atomare Speicherung mit Änderungen |
| Additive Audit-Tabelle | Atomare Speicherung, strukturierte Abfragen | Eigene Löschfristen und Zugriffsschutz nötig |
| Externer Audit-Dienst | Getrennte Vertrauensgrenze | Zusätzlicher Betrieb und Datenübertragung |

## Entscheidung und Begründung

Empfohlen ist eine separate, additive Audit-Tabelle ohne externe Abhängigkeit. Ereignisse enthalten interne Konto-IDs, Aktion, Zeit und Ergebnis. Trigger verhindern gewöhnliche Änderungen, Löschungen und TRUNCATE.

## Folgen

- Das Fundament bleibt ohne Aufrufer oder HTTP-Endpunkt. Ein aktivierter Dienst ist Teil einer späteren Freigabe.
- Konto-IDs sind weiterhin personenbezogen. Vor Nutzung müssen Aufbewahrungsfrist, Löschung und Berechtigungen geprüft werden.
- Datenbank-Owner können Trigger entfernen; das Audit ist nicht manipulationssicher gegenüber privilegierten Datenbankadministratoren.
- Das Schema muss vor einem Rückwechsel geprüft werden ([ADR-0011](0011-kompatibilitaet-und-schema-versionierung.md)).

## Bestätigung

Datenbanktests prüfen Reihenfolge, Begrenzung, Mandantentrennung, erlaubte Felder, unveränderliche Ereignisse und Transaktionsrollback. Die spätere API benötigt eigene Autorisierungs- und MFA-Tests.

## Erneute Prüfung und Referenzen

Vor dem ersten produktiven Audit-Ereignis und bei Änderungen der Rollen oder Aufbewahrung erneut prüfen. Siehe #368 und #370.
