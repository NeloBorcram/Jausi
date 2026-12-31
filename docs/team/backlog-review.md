# Story- und Epic-Übersicht

**Kurzfassung:** Technischer Abgleich vom 31.12.2026 auf main `7d5e35d`. Umsetzung, Freigabe und menschliche Abnahme getrennt. Die verlinkten Anforderungen und Issues bleiben der Vertrag.

## Kurs-Stories (unveränderte Prioritäten)

Die [Akzeptanzkriterien](../requirements.md#user-stories-mit-akzeptanzkriterien) bleiben vollständig erhalten. „Kernpfad“ bedeutet implementiert und automatisiert geprüft, nicht auf Zielgeräten abgenommen. Teilweise bedeutet eine Teilfunktion oder eine installationsabhängige Umsetzung.

| Anwendungsfall | Kernpfad | Teilweise / optional | Offen oder geplant |
| --- | --- | --- | --- |
| AF-1 Vorrat | US-01, US-02, US-03, US-13 | – | US-14, US-15, US-17, US-18 (eigene Zutaten), US-21 (Kategorien), US-33 (Notiz) |
| AF-2 Rezepte | US-04, US-05, US-06, US-07, US-19, US-32 | US-16 (strukturierte Schritte, #644) | US-11 (Rezeptfavoriten), US-22 (Kategorien) |
| AF-3 Matching | US-08, US-09 | US-10 (Sortierung/Filter; exakt zwei fehlende Zutaten gesondert abnehmen) | – |
| AF-4 Einkauf | – | US-12, US-20 (optionale Einkaufs-Beta, #611/#623) | US-28 (Offline-Schreiben) |
| AF-5 Kochen | US-05 | US-16, US-30 (Schritthilfen und Offline-Lesen, nicht Offline-Buchungen) | – |
| AF-6 Konto | US-23, US-24, US-26, US-30 | US-25 (Keycloak-Reset; kein nativer Mail-Reset), US-31 (Texte vorhanden, fachliche Abnahme offen) | US-29 (allgemeiner Datenexport; Rezept-JSON ist kein Kontoexport) |
| AF-7 Verbrauch | – | – | US-27 (Verbrauchsstatistik) |

Nachweise: [Testzuordnung](../testing.md), [Release-Stand](projektstatus.md), [MVP-Abnahme](../mvp.md#geplante-spätere-produktabnahme). Die vollständige Smartphone-, Offline- und Datenschutzabnahme bleibt offen. Der kleine Kurs-MVP wird nicht nachträglich erweitert.

## Epics und Integrationsstränge

| Epic / Strang | Geliefert in main | Rest / nächster Nachweis |
| --- | --- | --- |
| [#320 Identität und Zugriff](https://github.com/NeloBorcram/Jausi/issues/320) | Keycloak/Google, stabile Konto-ID, Migration, Sitzungen, Freigaben, PAT | Live-Abnahme Mail, Sperre, Wiederherstellung, Mehrfachanmeldung; Microsoft offen |
| [#368 Administration](https://github.com/NeloBorcram/Jausi/issues/368) | Benutzer, Rollen, Audit, Themen, Kochlayouts, Rollenfreigabe für PATs, Monitoring | Betriebs-/Rollenabnahme, öffentliche Moderation und Kontoeinladungen offen |
| [#548 Erste Nutzung](https://github.com/NeloBorcram/Jausi/issues/548) | Freiwillige Vorlieben, Beispielkopien, Zeitbereich, Schnellwahl, robuste Navigation | Unbegleitete Erstnutzung und reale Geräteperformance (#612) |
| [#591 Einkauf/Haushalt/Kochen](https://github.com/NeloBorcram/Jausi/issues/591) | Listen, Gastlinks, dauerhafte Haushalte, Kochdetails und Varianten | Gemeinsame Geräteabnahme, freiwilliger Push (#613), gemessener Vorrat als Entwurf |
| [#631 Rezeptintegration](https://github.com/NeloBorcram/Jausi/issues/631) | JSON 1.0/1.1, MCP mit kurzlebigen Rezept-Tokens, Redaktion (#632/#644) | OAuth/MCP-Entwurf [#641](https://github.com/NeloBorcram/Jausi/pull/641) konfliktbehaftet; nicht in main |
| [#653 PAT](https://github.com/NeloBorcram/Jausi/issues/653) | Scoped PAT, Rollenfreigabe, Staging-Header, [HTTP-Regression](https://github.com/NeloBorcram/Jausi/pull/664) | Echte geschützte Staging-Proxy-Abnahme; Live-Widerruf in Produktion geprüft |
| [#636 Monitoring](https://github.com/NeloBorcram/Jausi/issues/636) | Statusseite, private Übersicht und optionale Alarme | Host-Collector, Zustellung und Messdichte nachweisen |
| [#579 Selfhosting](https://github.com/NeloBorcram/Jausi/issues/579) | Eigenständiges Docker-Compose, lokale Konten | Frischer Fork, Sicherung/Rücksicherung und Bootstrap-Owner |

## Backlog-Pflege

[Offene Issues](https://github.com/NeloBorcram/Jausi/issues?q=is%3Aissue+is%3Aopen) enthalten für alle 61 offenen Issues den individuellen technischen Abgleich und Restkriterien. Alte Vorschläge, Akzeptanzkriterien und Teamwortlaut bleiben erhalten; grüne CI, Auslieferung oder eine einzelne Testhandlung ersetzen keine vollständige Abnahme.

Priorität: echte Geräte-/Erstnutzungsabnahme und verlässliche Release-Nachweise vor zusätzlicher Komplexität. Responsive Ansichten und aktuelle Hilfe weiterentwickeln. Keine neue Scope-Entscheidung für Mengenverbrauch, Monetarisierung, Bilder oder zusätzliche Infrastruktur ableiten.

## Nutzerhilfe und Entwicklerdokumentation

Die öffentliche, mehrsprachige App-Hilfe liegt in `frontend/src/pages/HelpPage.vue` und den Sprachdateien. Sie ist unter `/help` erreichbar, ohne neue eigene API-Abfragen. Bestätigte Moderator-, Admin- und Owner-Rollen erhalten zusätzliche Erläuterungen. Es werden keine Betriebsanweisungen, Geheimnisse oder Berechtigungen ausgeliefert. Die technische Dokumentation bleibt im [README](../../README.md) und in `docs/`. Neue Funktionen: Nutzerhilfe und technische Verträge gemeinsam aktualisieren.
