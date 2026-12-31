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

Vorgeschlagen ist der gemeinsame flüchtige Sitzungskontext mit fünf Minuten für Anzeigehinweise. Gleichzeitige Abfragen teilen einen Abruf und den dazugehörigen Live-Sitzungsnachweis. Die Funktionsantwort enthält weiterhin keine Kontoidentifikatoren. Der bestehende API-Vertrag und die serverseitige Autorisierung bleiben unverändert; die HTTP-Antwort bleibt nicht speicherbar.

Gezielte fachliche Lesecaches haben eigene Fristen: persönlicher Vorrat 30 Sekunden, Rezeptarchiv und Einkaufsfavoriten 60 Sekunden, Zutatenkatalog 24 Stunden. Kontobezogene Schlüssel enthalten auch Sitzungsrevision und Sprache. Der Feature-Cache gilt fünf Minuten ab erfolgreichem Abruf; bei Navigation oder Rückkehr in die App wird nach Fristablauf erneut abgerufen, ohne Hintergrund-Polling nur für Flags. Die Browser-Tabs signalisieren lokale Änderungen ohne Daten oder Identitäten. Explizite Aktualisierung bleibt live. Bei Mutation, Sitzungswechsel, Verbindungswechsel oder Ablehnung verfallen betroffene Speicherungen. Gemeinsam genutzte Inhalte mit widerrufbarem Zugriff bleiben live.

Der vorgeschlagene serverseitige Refresh verwendet nur bereits autorisierte, sitzungsgebundene Keycloak-Clients. Er erweitert weder die signierten Rollen noch MFA-Nachweise und darf keine abgelaufene oder widerrufene Sitzung wiederherstellen. Nur sichtbare, kürzlich benutzte Browser können die Erneuerung auslösen: ein Aktivitätshinweis steuert den Refresh, nicht die Autorisierung. Der Refresh beginnt höchstens 60 Sekunden vor Ablauf des Access-Tokens und verwendet einen serverseitig an die HttpSession gebundenen Client. Eine auf 2048 aktive Versuche begrenzte, 30 Sekunden gültige Deduplizierung schützt auch vor parallelen Anfragen mit einem veralteten JDBC-Sitzungsstand. Fehlgeschlagene Erneuerungen lassen die bestehenden Live-Prüfungen unberührt; kein unbeaufsichtigtes Verlängern durch Einkaufslisten-Polling. Die bestehenden Grenzen (30 Minuten Inaktivität und 8 Stunden maximale Keycloak-Sitzung, 5 Minuten Access-Token) bleiben unverändert. Eine Konfigurationsänderung dieser Grenzen erfordert eine abgestimmte Anpassung der Realm-, Client- und Live-Prüfungs-Grenzen. Bereits vorhandene Sitzungen erhalten den neuen Refresh-Client nach erneuter Anmeldung.

## Folgen

- Keine neue Infrastruktur. Keine TTL für serverseitige Rechte oder Live-Sitzungsprüfung.
- Fremde Änderungen an Anzeigehinweisen werden spätestens beim nächsten Abruf nach Ablauf erkannt.
- Messwerte im synthetischen Browserprofil sind keine Messung des öffentlichen Betriebs.

## Bestätigung

Synthetische Vorher-Messung mit 360 px und 150 ms API-Latenz, fünf Runden: Vorrat 217 ms, Rezepte 199 ms, Einkauf 817 ms (Median). 40 Feature- und 30 Sitzungsabfragen, 5 Rezept- und 10 Vorratsabfragen. CI-Lauf 53000646184. Zwischenmessung (CI-Lauf 53003012062): 66/59/233 ms (Vorrat/Rezepte/Einkauf), keine weiteren Flag-, Sitzungs-, Vorrats-, Rezept- oder Favoritenabfragen, 15 statt 105 API-Abfragen. Die Einkaufslistenübersicht und die zuvor bestätigte Liste werden parallel live gelesen; die Liste wird nur gezeigt, wenn beide Antworten den Zugriff bestätigen.

Regressionstests für wiederholte Navigation, Kontowechsel, Invalidierung, Fehlschläge und Ablauf. Vorher und nachher identische Browser-Fixture mit festem Latenzprofil messen; Live-Abnahme separat.

## Erneute Prüfung und Referenzen

Bei zusätzlichem Rollout, gemeinsam genutzten Caches oder Änderungen der Identitätsinfrastruktur erneut prüfen. [ADR-0023](0023-funktionsfreigabe.md), [ADR-0016](0016-live-sitzungspruefung.md).
