---
status: "vorgeschlagen"
datum: "2026-12-29"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0043: Read-only Betriebsmonitoring und externe Verfügbarkeit

## Kontext und Fragestellung

Jausi benötigt außerhalb des Kurs-MVP einen Status für Betrieb und Ausfall (#636, NFR-04). Eine Überwachung im selben VPS kann dessen Ausfall nicht melden. Bereits vorhanden: HTTPS-Health, getrennte Releases, GitHub Pages sowie Sicherungen.

## Entscheidungskriterien

- Externer Check bleibt beim VPS-Ausfall erreichbar; fehlende oder veraltete Messungen bleiben unbekannt.
- Öffentliche Statusseite nur mit Verfügbarkeit, ausgelieferter Version und Stichprobenhistorie.
- Private Betriebsinformationen nur für OWNER und ADMIN mit live geprüfter Rolle.
- Kein Docker-Socket, SSH-Schlüssel, Netcup-Zugang oder Schreibrecht für die App.

## Erwogene Optionen

| Option | Nutzen | Nachteil |
| --- | --- | --- |
| Netcup SCP | Host-Last, Anbieterstatus | Kein End-to-End-App-Monitoring |
| Upptime / GitHub Actions | Externe Messung, geringe VPS-Last | Best-Effort-Zeitplan |
| Beszel / Uptime Kuma | Host-Metriken und unabhängige Alarme | Zusätzlicher Betrieb, Rechte, Sicherung |
| Prometheus / Grafana | Umfangreiche Zeitreihen | Für den kleinen VPS zunächst höherer Aufwand |

## Entscheidung und Begründung

Vorschlag: kleine externe GitHub-Actions-Messung mit separatem Datenbranch und bestehender Pages-Auslieferung. Die öffentliche Seite veröffentlicht keine internen Komponenten, Logs oder Zugangsdaten. Die tatsächlich ausgelieferte Version stammt aus dem App-Artefakt, nicht aus main. Verfügbarkeit bezeichnet erfolgreiche Stichproben, keine garantierte zeitgewichtete SLA. Fehlende Messungen und Datenalter werden sichtbar.

Private Administration verwendet den bestehenden Rollencheck. Host-Metriken und Containerzustände sollen später über einen getrennten, lesenden Collector bereitstehen. Beszel und Uptime Kuma bleiben optionale, unabhängig betreibbare Komponenten. ntfy ist ein optionaler HTTP-Pub/Sub-Alarmkanal für Zustandswechsel; keine offenen Schreibtopics oder Zugangsdaten im Repo.

## Folgen

- Externe Checks verwenden weder VPS-Operations noch Release-Secrets. Schreibzugriff auf den Datenbranch bleibt auf den Statusworkflow begrenzt; main-Schutz bleibt erhalten.
- Erst nach Betriebsfreigabe entstehen zusätzliche Host-Dienste, Mounts oder Geheimnisse. Keine neuen öffentlichen Verwaltungsendpunkte.
- GitHub-Zeitplan kann ausfallen oder verzögern; keine Hochverfügbarkeitsgarantie. Staging und Datenbanken bleiben privat.
- Rollback: Statusworkflow deaktivieren; vorhandene Pages-Startseite und Release-Pipeline bleiben erhalten.

## Bestätigung

Geplant: ungültige Health-Antwort, Timeouts, Redirects, veraltete Daten, Stichprobenquote, Versionswechsel, Rollenprüfung und keine unberechtigte Offenlegung. Staging sowie Android-Alarm-Empfang separat abnehmen.

## Erneute Prüfung und Referenzen

[ADR-0029](0029-app-versionierung.md), [ADR-0040](0040-vps-wartung.md), [ntfy](https://docs.ntfy.sh/), [Beszel](https://github.com/henrygd/beszel), [Uptime Kuma](https://github.com/louislam/uptime-kuma). Neubewertung vor Host-Installation oder Erweiterung der öffentlichen Daten.
