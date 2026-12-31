---
status: "vorgeschlagen"
datum: "2026-12-31"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0047: Sitzungskontext und begrenzte Lesecaches

## Kontext und Fragestellung

Bei mobiler Navigation werden Funktionsfreigaben, Sitzungsnachweise und fachliche Daten mehrfach geladen (NFR-01, NFR-02, NFR-04). [ADR-0016](0016-live-sitzungspruefung.md) verlangt weiterhin aktuelle serverseitige Autorisierung. Der Vorschlag betrifft Anzeige und Sitzungsfortführung, nicht die Erweiterung von Rechten.

## Entscheidungskriterien

- Schnelle Navigation ohne erneute, identische Anfragen.
- Strikte Trennung nach Konto, Sitzung, Sprache und Verbindung.
- Keine Token-Geheimnisse oder privilegierten Entscheidungen im Browser-Cache.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Jede Seite lädt getrennt | Einfache Aktualität | Wiederholte Anfragen, sichtbare Verzögerungen |
| Gemeinsamer flüchtiger Sitzungskontext | Wiederverwendung und gemeinsame laufende Anfragen | Explizite Invalidierung erforderlich |
| Langlaufende Bearer-Tokens mit UI-Daten | Kein separater Abruf | Veraltete Rechte, größerer Schadensradius |

## Entscheidung und Begründung

Vorgeschlagen ist der gemeinsame flüchtige Sitzungskontext mit fünf Minuten für Anzeigehinweise. Gleichzeitige Abfragen teilen eine Anfrage. Die Live-API bleibt maßgeblich; die HTTP-Antwort bleibt nicht speicherbar.

Gezielte fachliche Lesecaches haben eigene Fristen. Explizite Aktualisierung bleibt live. Bei Mutation, Sitzungswechsel, Verbindungswechsel oder Ablehnung verfallen betroffene Speicherungen. Gemeinsam genutzte Inhalte mit widerrufbarem Zugriff bleiben live.

Der vorgeschlagene serverseitige Refresh verwendet nur bereits autorisierte, sitzungsgebundene Keycloak-Clients. Er erweitert weder die signierten Rollen noch MFA-Nachweise und darf keine abgelaufene oder widerrufene Sitzung wiederherstellen. Lebensdauer und Erinnerungsfunktion werden getrennt von der Anzeigeoptimierung geprüft.

## Folgen

- Keine neue Infrastruktur. Keine TTL für serverseitige Rechte oder Live-Sitzungsprüfung.
- Fremde Änderungen an Anzeigehinweisen werden spätestens beim nächsten Abruf nach Ablauf erkannt.
- Messwerte im synthetischen Browserprofil sind keine Messung des öffentlichen Betriebs.

## Bestätigung

Regressionstests für wiederholte Navigation, Kontowechsel, Invalidierung, Fehlschläge und Ablauf. Vorher und nachher identische Browser-Fixture mit festem Latenzprofil messen; Live-Abnahme separat.

## Erneute Prüfung und Referenzen

Bei zusätzlichem Rollout, gemeinsam genutzten Caches oder Änderungen der Identitätsinfrastruktur erneut prüfen. [ADR-0023](0023-funktionsfreigabe.md), [ADR-0016](0016-live-sitzungspruefung.md).
