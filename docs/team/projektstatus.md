# Projektstatus und Vergleich

**Kurzfassung:** Wiederholbare Vorlage für eine Bestandsaufnahme pro Meilenstein. Implementierung, Belege und menschliche Abnahme getrennt bewerten. Kein Prozentwert ohne definierten Nenner.

## Aktueller Meilenstein: 31.12.2026

| Ebene | Beleg |
| --- | --- |
| Staging, zuletzt ausgeliefert | v0.8.0.30, `2d3a32e`, [Release 53004996898](https://github.com/NeloBorcram/Jausi/actions/runs/53004996898): N−1, Keycloak-Matrix und öffentlicher Smoke grün; geschützter Smoke übersprungen |
| Produktion, zuletzt promoviert | dieselbe Revision, [Auslieferung 53011193425](https://github.com/NeloBorcram/Jausi/actions/runs/53011193425) erfolgreich; [Statusseite](https://jausi.at/status/) meldete am 31.12. um 19:10 MEZ v0.8.0.30 |
| main (Vorlage dieses Reviews) | `7d5e35d`: zusätzlich vier PAT-HTTP-Regressionsprüfungen, [CI 53014625330](https://github.com/NeloBorcram/Jausi/actions/runs/53014625330) · 1.024 Backend-Tests grün (vier neue Fälle in 4,4 s) |
| Frontend | 1.802 Unit-Tests im genannten Staging-Release grün; gleiche Browser-Fixture: 15 statt 105 Folgeanfragen ([#661](https://github.com/NeloBorcram/Jausi/pull/661)), keine reale Mobilfunkmessung |

Seit v0.7 ergänzt: adaptive Kochschritte, Haushalte, kontrollierte Produktfreigaben, SMTP-Versandstatus, JSON/MCP, PATs, Swagger, automatische Build-Revision und Monitoring. Siehe [Story-/Epic-Übersicht](backlog-review.md). Die neue Hilfe ist Teil des Quellstands; Auslieferung und Geräteprüfung separat.

Externe PAT-Live-Abnahme in Produktion am 31.12.: Rezeptlesen, Anlegen und Ändern erfolgreich, nach manuellem Widerruf 401. Staging-Proxy-Fall ist in CI an der App-Grenze geprüft, authentifizierte Live-Prüfung bleibt separat. Keine Aussage über alle Produktfreigaben oder aktuelle Verfügbarkeit ohne neue Messung.

## Bewertungsmaßstab

0 = fehlt; 1 = Entwurf; 2 = teilweise umgesetzt; 3 = Kernpfad umgesetzt; 4 = automatisiert breit geprüft; 5 = auf Zielgeräten abgenommen und betrieblich nachgewiesen. Unbekannt explizit markieren. Punkte sind Einschätzungen, keine Fertigstellungsprozente.

## Vorlage und Ausgangsstand

**26.12.2026, main `b9ba4db` vor weiterer UX-Arbeit.** Referenz: [Testmesswerte](../testing.md#messwerte). Staging `4750b3a`, Produktion `9694378` laut [lesendem Betriebscheck](https://github.com/NeloBorcram/Jausi/actions/runs/51940193583). Kein neuer Betriebsnachweis.

| Teil | Punkte | Nachweis / nächste Abnahme |
| --- | ---: | --- |
| Konto und Anmeldung | 4 | Lokale Tests; produktive zentrale Anmeldung separat |
| Vorlieben, Einstieg | 3 | Freiwilliger Assistent; Erstnutzung beobachten |
| Vorrat und Erfassung | 4 | Suche, Schnellwahl, exakte IDs; Smartphone messen |
| Archiv und Matching | 4 | Eigene Rezepte, fehlende Zutaten; Aufgabe auf Zielgeräten |
| Beispielkatalog und Varianten | 3 | 40 Rezepte, 7 Variantenpaare; redaktionelle Prüfung |
| Offline und Isolation | 4 | Browser-Regression; Android/iPhone ausstehend |
| Verwaltung und Freigaben | 3 | Zielgruppen, Rollen; geschützte Staging-Abnahme |
| Barrierefreiheit/Usability | 3 | Automatisierte Prüfungen; echte Gerätetests offen |
| CI und Qualität | 4 | Main-CI grün, vollständiger Release älter |
| CD und Wiederherstellung | 3 | Getrennte Revisionen; nächste vollständige Abnahme |
| Datenschutz und Sicherheit | 3 | Tests und Gates; offene Freigaben, Rücksicherung |
| Dokumentation und Abgabe | 4 | Kursdokumente; Team bewertet, Demo offen |

**Technischer Vergleich 27.12.:** [v0.3.3-PR-CI](https://github.com/NeloBorcram/Jausi/actions/runs/52022302691) mit 1570 Frontend- und 895 Backend-Tests sowie Browser-Fixtures grün. Rollen- und Mailabnahme bleiben offen. [v0.3.2-Staging](https://github.com/NeloBorcram/Jausi/actions/runs/52011116943) und [Produktions-Promotion](https://github.com/NeloBorcram/Jausi/actions/runs/52018527204) waren erfolgreich; keine Aussage über spätere Laufzeit.

**Meilenstein v0.7.0 (27.12.2026):** main und Staging `2536a07c`, Produktion zuletzt `09b3ca5f` (v0.3.3). [PR #611](https://github.com/NeloBorcram/Jausi/pull/611), [CI](https://github.com/NeloBorcram/Jausi/actions/runs/52156805666), [Staging](https://github.com/NeloBorcram/Jausi/actions/runs/52157802667). 1704 Frontend- und 928 Backend-Tests grün. N−1 und öffentliche Staging-Abnahme grün; authentifizierte Abnahme nicht ausgeführt.

**Nachtrag 27.12.:** v0.7.0 `e69a496d` wurde erfolgreich nach [Staging](https://github.com/NeloBorcram/Jausi/actions/runs/52162731300) und [Produktion](https://github.com/NeloBorcram/Jausi/actions/runs/52174414592) ausgeliefert. Die [echte Keycloak-Prüfung](https://github.com/NeloBorcram/Jausi/actions/runs/52179592849) bestätigte den Backport inklusive Rückweg; [#615](https://github.com/NeloBorcram/Jausi/pull/615) ist zusammengeführt. Rollen und Beta-Mail benötigen weiterhin eine geschützte Live-Abnahme. v0.8.0 ist der nächste Staging-Kandidat.

| Teil | Punkte | Nachweis / nächste Abnahme |
| --- | ---: | --- |
| Konto und Anmeldung | 4 | Live-Rollen, Geräte- und SMTP-Nachweis offen |
| Vorlieben, Einstieg | 4 | Zielgruppen und schnelle Erfassung, Beobachtung offen |
| Vorrat und Erfassung | 4 | Präsenz statt Mengenabgleich |
| Archiv und Matching | 4 | Leseansicht, Mengen- und Variantenwahl |
| Beispielkatalog und Varianten | 4 | Redaktion und echte Rezeptprüfung offen |
| Offline und Isolation | 4 | Lesen; keine Offline-Schreibwarteschlange |
| Einkauf und Kochen | 4 | Listen, Gastlink, Mitglieder, Archiv, Kochschritte |
| Verwaltung und Freigaben | 3 | Rollen- und Mail-Live-Abnahme ausstehend |
| Barrierefreiheit/Usability | 3 | Android und iPhone testen |
| CI und Qualität | 4 | Test- und Release-CI bestanden |
| CD und Wiederherstellung | 4 | Staging verifiziert; Produktion separat |
| Datenschutz und Sicherheit | 3 | Betriebs- und Teamabnahme offen |
| Dokumentation und Abgabe | 4 | [Systemmodell](systemmodell.md), Evaluation separat |

Frontend-Hauptchunk 98,12 kB gzip, Einkauf 10,07 kB, Gastansicht 1,72 kB. Matching-Test Median 0,141 ms; Zutatenvorschläge serverseitig Median 5 ms. Keine Geräte- oder End-to-End-Latenzmessung.

Für jeden Folgebericht dieselben Zeilen verwenden. Datum, getestete Branch-/Build-Revision, Staging/Produktion, relative Änderung, Beleg und offene Abnahme notieren. Bei geänderten Kriterien vorigen Wert nicht nachträglich ändern.

## Kennzahlen und Abnahme

| Kennzahl | Ausgangswert | Nächster Messwert |
| --- | --- | --- |
| Frontend-/Backend-Tests, Zeilenabdeckung | [Tests](../testing.md#messwerte) | offen |
| Vollständiger Browser-Release | 314 Tests, ältere Revision | offen |
| Katalog | 265 Zutaten, 40 Beispiele | offen |
| Erstes Gericht ohne Anleitung | nicht erhoben | offen |
| Zehn Zutaten erfassen | nicht erhoben | offen |
| Offline auf Android und iPhone | nicht erhoben | offen |
| Release / Wiederherstellung | letzte Nachweise siehe oben | offen |

## Nächste Iterationen

1. **P0:** vollständiger Release, gezielte Staging-Freigaben, Geräte- und Offline-Prüfung, Erstnutzungs-Test; Datenschutz und Rücksicherung prüfen.
2. **P1:** weniger Schritte vom Vorrat zum Gericht; einfache Suche und klare fehlende Zutaten. Weiter gepflegte Beispiele und vollständige Varianten. Private Installation nachvollziehbar testen.
3. **P2:** [Einkauf und Kochen](einkaufsplanung.md) außerhalb des MVP auf Staging erproben; gemeinsame Listen, Gastzugriff und Buchungen erst nach gesonderter Entscheidung.

Backlog-Pflege: erledigte Kriterien mit PR-Beleg schließen. Veraltete, nicht mehr geplante Ideen begründet schließen. Teilweise umgesetzte Stories nach Restkriterien schneiden. Keine Produktions- oder Teamfreigabe aus grüner CI ableiten. [Kursvorgaben](kursvorgaben.md) und [Gerätetest](geraetetest.md) bleiben maßgeblich.
