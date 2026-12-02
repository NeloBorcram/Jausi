# Offene Teamfragen

Alle Fragen, die das Team gemeinsam entscheiden muss, stehen nur hier; die anderen Dokumente verlinken auf die Nummer. Nach der Teamsitzung die Entscheidung eintragen, das betroffene Dokument anpassen und die Zeile nach unten zu „Entschieden“ verschieben. Stand: 02.12.2026.

## Offen

Derzeit keine. Neue Fragen mit der nächsten freien Nummer (T17) eintragen.

## Entschieden

| # | Entscheidung | Von, Datum |
| --- | --- | --- |
| T1 | Kein Einwand gegen Client-Server mit Konten; [ADR-0002](../adr/0002-architekturstil-client-server.md) gilt seit 15.11.2026. | Roger, 02.12.2026 |
| T2 | Manuels Vorschlag gilt ohne Installation auf dem Startbildschirm: Vorrat und Rezepte sind ohne Verbindung lesbar (US-30 wird Must), das Matching läuft nur in der Web-App, Ändern nur online ([ADR-0005](../adr/0005-offline-lesen-und-matching-im-client.md)). Infrastruktur und Releases regelt [ADR-0004](../adr/0004-ausfuehrbare-basis.md). | Roger, 02.12.2026 |
| T3 | Selbsteinschätzungen aller vier liegen vor ([ADR-0003](../adr/0003-technologie-stack.md#kenntnisse-im-team)). | Roger, 02.12.2026 |
| T4 | Stack: Spring Boot, Vue mit TypeScript, PostgreSQL und Spring Security; nur ein Backend ([ADR-0003](../adr/0003-technologie-stack.md)). | Roger, 02.12.2026 |
| T5 | Node 22 auf `develop` war keine Vorentscheidung für den Stack. | Roger, 13.11.2026 |
| T6 | Hosting auf Azure mit Studierenden-Guthaben; Staging-Prüfung mit manueller Produktionsfreigabe, ohne Slot-Tausch ([ADR-0004](../adr/0004-ausfuehrbare-basis.md) ersetzt damit [ADR-0001](../adr/0001-infrastruktur-und-release.md); [hosting.md](../hosting.md)). | Roger, 02.12.2026 |
| T7 | Die Azure-Quote (App Service B1/F1 mit Quote 0) und der Gratistarif für PostgreSQL werden beim ersten Deployment in [#16](https://github.com/NeloBorcram/Jausi/issues/16) geklärt; bis dahin wird lokal entwickelt (T9). | Roger, 02.12.2026 |
| T8 | Verantwortliche für die Risiken nach Rolle: Infrastruktur, Hosting und Offline Manuel; Sicherheit, Stack und Modulgrenzen Roger; Zutatenkatalog Manuela; E-Mail Alex ([architecture.md](../architecture.md#risiken-und-schwachstellen-ai-review)). | Roger, 02.12.2026 |
| T9 | Bestätigt: Die Entwicklung der App wartet nicht auf die Infrastruktur. | Roger, 02.12.2026 |
| T10 | Eine Anmeldung bleibt 30 Minuten nach der letzten Nutzung gültig, auch wenn der Browser geschlossen wird (US-24 AK 4 angepasst). | Roger, 13.11.2026 |
| T11 | Sperre nach fehlgeschlagenen Anmeldungen nur, wenn im Kurs Zeit bleibt. | Roger, 13.11.2026 |
| T12 | Ein Konto lässt sich nur mit dem Passwort löschen (US-26 AK 1 und AK 3). | Roger, 13.11.2026 |
| T13 | Platzhalter der [Datenschutzerklärung](../../frontend/src/legal/privacy.de.md) und des [Impressums](../../frontend/src/legal/imprint.de.md) (Verantwortliche, Kontakt, Aufbewahrung der Sicherungen, Server-Protokolle, Vertrag mit dem Hoster, Ansprechperson für Anfragen) füllt das Team vor dem Go-Live ([#36](https://github.com/NeloBorcram/Jausi/issues/36), blockiert das Deployment #27); für die Entwicklung reichen die Platzhalter. | Roger, 03.12.2026 |
| T13a | Das Impressum ist im MVP ein Platzhalter. | Roger, 13.11.2026 |
| T14 | Reihenfolge der Zutaten im Rezept und Längengrenzen für Name, Zubereitung und Menge legt fest, wer US-04 umsetzt ([#5](https://github.com/NeloBorcram/Jausi/issues/5)); Ergebnis in [datenmodell.md](../datenmodell.md#entitäten). | Roger, 02.12.2026 |
| T15 | Der AI-Entwurf des Zutatenkatalogs (218 Zutaten) wird bei der Katalog-Migration in [#16](https://github.com/NeloBorcram/Jausi/issues/16) durchgesehen; Pflege durch Manuela (T8). | Roger, 02.12.2026 |
| T15a | Zutatenkatalog: Bezeichnungen nach österreichischem Alltagsgebrauch, grob unterteilt ([datenmodell.md](../datenmodell.md#entitäten)). | Roger, 13.11.2026 |
| T16 | Roger fiel auf, dass der Code deutsche Bezeichner enthält, obwohl das nie beschlossen war. Code und Kommentare sind englisch, die Doku bleibt deutsch, die Oberfläche ist über Sprachdateien für weitere Sprachen vorbereitet ([ADR-0006](../adr/0006-sprache-im-code-und-mehrsprachigkeit.md)). | Roger, 02.12.2026 |
