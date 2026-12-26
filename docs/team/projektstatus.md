# Projektstatus und Vergleich

**Kurzfassung:** Wiederholbare Vorlage für eine Bestandsaufnahme pro Meilenstein. Implementierung, Belege und menschliche Abnahme getrennt bewerten. Kein Prozentwert ohne definierten Nenner.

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
