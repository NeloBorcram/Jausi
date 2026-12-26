---
status: "vorgeschlagen"
datum: "2026-12-26"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0030: Schnelle Prüfprofile und ein nachvollziehbarer Release

## Kontext und Fragestellung

Die Oberfläche ändert sich vor Version 1 häufig. Ein Release vom 26.12.2026 scheiterte nach 6:31 Minuten an einer fest kodierten Katalogdauer. Ein vorheriger Lauf scheiterte an HTTP 429 bei der Maven-Artefaktauflösung. Manuel beauftragte eine schnellere, API-orientierte CI und eine zusammenhängende Release-Übersicht.

## Entscheidungskriterien

- API-Vertrag, Kontotrennung, Sicherheitsprüfungen, Abdeckung und Datenbank-Kompatibilität bleiben verbindlich.
- Kleine Änderungen erhalten schnelle Rückmeldung. UI-Regressionen bleiben reproduzierbar prüfbar.
- Auslieferung nutzt exakt das geprüfte Artefakt. Staging und Produktion bleiben getrennt.

## Erwogene Optionen

| Option | Vorteil | Risiko |
| --- | --- | --- |
| Vollständiger Browserlauf bei jedem Release | Breite automatisierte UI-Abnahme | Laufzeit und Anpassungsaufwand bei häufigen UI-Änderungen |
| Wesentliche Browserfälle plus vollständiger Lauf auf Auftrag | Schneller, API-orientierter Alltag | Detailregressionen können bis zur gezielten Abnahme unentdeckt bleiben |
| Browserprüfungen komplett abschalten | Kürzeste Laufzeit | Keine integrierte UI/API-Prüfung |

## Entscheidung und Begründung

Vorgeschlagen wird der zweite Prüfmodus. Betroffene PRs und main behalten Unit-, Integrations-, Vertrags- und gezielte Browserprüfungen. Der normale Release prüft wesentliche Abläufe mit dem auslieferbaren JAR. Der umfassende Browserlauf bleibt über eine ausdrücklich gewählte Option verfügbar und ist dann ebenfalls verbindlich. Keine Tests werden kommentarlos gelöscht oder als bestanden gewertet.

Der Owner hat die Erstellung des PR-Stacks beauftragt. Die Teamfreigabe dieses Vorschlags bleibt offen. Produktionsfreigabe, Datenbank-Schutz, Betriebsberechtigungen und tatsächliche Abnahme richten sich weiterhin nach [ADR-0010](0010-staging-promotion.md) und [ADR-0025](0025-owner-releasebereitschaft.md).

## Folgen

- Aufwendige UI-Detailprüfungen laufen auf Auftrag, vor fachlichen UI-Abnahmen und spätestens vor Version 1.
- Transiente Auflösungsfehler erhalten begrenzte Wiederholungen; Testfehler werden nicht wiederholt, um sie zu verdecken.
- Eine Laufübersicht verlinkt separate Produktionsentscheidungen, ohne Freigaben zu ersetzen.

## Bestätigung

Geplante Prüfungen: Workflow- und Gate-Tests, gezielter Browserlauf, vollständige fachliche API-Tests und N−1-Test. Die Laufzeit und Fehlerraten werden über mehrere CI-Läufe gemessen. Staging-Abnahme und Produktionsnachweise erfolgen getrennt.

## Erneute Prüfung und Referenzen

Vor Version 1, bei gehäuften UI-Regressionen oder geänderten Akzeptanzkriterien den Prüfmodus überprüfen. Siehe [Teststrategie](../testing.md) und [Staging-Ablauf](../team/staging-release.md).
