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
- Keine aktive Lese- oder Schreibschnittstelle vor Freigabe der Rollenprüfung.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Anwendungslog | Einfach und bereits vorhanden | Keine atomare Speicherung mit Änderungen |
| Additive Audit-Tabelle | Atomare Speicherung, strukturierte Abfragen | Eigene Löschfristen und Zugriffsschutz nötig |
| Externer Audit-Dienst | Getrennte Vertrauensgrenze | Zusätzlicher Betrieb und Datenübertragung |

## Entscheidung und Begründung

Empfohlen ist eine separate, additive Audit-Tabelle ohne externe Abhängigkeit. Ereignisse enthalten interne Konto-IDs, Aktion, Zeit und Ergebnis. Trigger verhindern gewöhnliche Änderungen, Löschungen und TRUNCATE.

## Folgen

- Die Kontosuche benötigt die Audit-Freigabe. Erfolgreiche Suchen speichern nur die Konto-ID des Handelnden, Aktion und Ergebnis vor der Ausgabe. Suchbegriffe und Treffer werden nicht gespeichert.
- Erst aktivieren, wenn die Rückfallversion den neuen Ereignistyp versteht. Keine Suchdaten in Zugriffsprotokollen.
- Die Lese-API bleibt mit `jausi.admin.audit.enabled=false` standardmäßig deaktiviert. Aktivierung erst nach Freigabe der Rollenprüfung und Aufbewahrung.
- Die freigegebene Verwaltungsoberfläche kann die Ereignisse auf Anforderung lesen. Sie verwirft angezeigte Ereignisse bei Sitzungswechsel, fehlender Rollenfreigabe oder fehlender Verbindung. Keine Offline-Kopie.
- Konto-IDs sind weiterhin personenbezogen. Vor Nutzung müssen Aufbewahrungsfrist, Löschung und Berechtigungen geprüft werden.
- Datenbank-Owner können Trigger entfernen; das Audit ist nicht manipulationssicher gegenüber privilegierten Datenbankadministratoren.
- Das Schema muss vor einem Rückwechsel geprüft werden ([ADR-0011](0011-kompatibilitaet-und-schema-versionierung.md)).

## Bestätigung

Datenbanktests prüfen Reihenfolge, Begrenzung, Mandantentrennung, erlaubte Felder, unveränderliche Ereignisse und Transaktionsrollback. Die Lese-API prüft wirksame Sitzungsrollen: Owner und Admin alle Ereignisse, Moderator nur eigene Aktionen. Jeder erfolgreiche Lesevorgang wird vor der Ausgabe protokolliert. Abgewiesene DEV-Zugriffe werden protokolliert; normale Konten können so keine Audit-Einträge auslösen.

## Erneute Prüfung und Referenzen

Vor dem ersten produktiven Audit-Ereignis und bei Änderungen der Rollen oder Aufbewahrung erneut prüfen. Siehe #368 und #370.
