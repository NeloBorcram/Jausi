---
status: "vorgeschlagen"
datum: "2026-12-22"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0008: Eigene Jausi-Instanz auf einem netcup-VPS

## Kontext und Fragestellung

Jausi soll unter app.jausi.at mit eigener Datenbank erreichbar sein. Anmeldung und dauerhafte Speicherung folgen [US-24, FR-06, NFR-03 und NFR-06](../requirements.md). Das Team prüft den Vorschlag unter [T18](../team/teamfragen.md#offen).

## Entscheidungskriterien

- EU-Standort, HTTPS und eine intern erreichbare Datenbank.
- Monatliches Budget bis 15 € für den VPS.
- Reproduzierbarer Betrieb mit manuell ausgelöstem Release und eigener Datenbank.

## Erwogene Optionen

| Option | Vorteile | Nachteile |
| --- | --- | --- |
| netcup VPS Lite mit Ansible und Compose | Niedrige Kosten, Serverkonfiguration in Git | Bestellung im Portal, Betrieb durch das Team |
| Hetzner Cloud | VM über offiziellen Terraform-Provider bestellbar | Günstiger Einstiegstarif bei der Prüfung unverfügbar |
| Render-Demo weiter nutzen | Bestehende Demo bleibt erreichbar | Abhängigkeit von den Grenzen des Demotarifs |

## Entscheidung und Begründung

Manuel wählt netcup für den Entwurf. Vorgeschlagen ist eine eigenständige Instanz mit Spring Boot, PostgreSQL und Caddy. Der manuelle Produktions-Workflow übernimmt das geprüfte Artefakt aus der App-CI (siehe [ADR-0010](0010-staging-promotion.md)). Diese Ergänzung berührt die für Azure festgehaltene Variante in [ADR-0004](0004-ausfuehrbare-basis.md) und die Render-Demo nicht.

## Folgen

Ein VPS ist ein gemeinsamer Ausfallpunkt. Updates, externe Sicherungen und Rücksicherung verantwortet der Betreiber. Die Datenbank startet leer und wird separat von anderen Instanzen betrieben.

## Bestätigung

Die Instanz läuft seit 22.12.2026; Deployment und HTTPS-Aufruf waren erfolgreich. Zur Rücksicherung und Abnahme siehe [Staging und Release-Promotion](../team/staging-release.md#abnahme-vor-freigabe); die Teamfreigabe (T18) bleibt offen. Die Einrichtung ist in [netcup-vps.md](../team/netcup-vps.md) beschrieben.

## Erneute Prüfung und Referenzen

Bei höherer Last, weiteren Projekten oder Anforderungen an Verfügbarkeit erneut prüfen. [netcup VPS Lite](https://www.netcup.com/de/server/vps-lite)
