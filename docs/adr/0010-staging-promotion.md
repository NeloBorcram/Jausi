---
status: "vorgeschlagen"
datum: "2026-12-23"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0010: Staging und kontrollierte Release-Promotion

## Kontext und Fragestellung

Nach Review soll ein Release zuerst in Staging laufen. Erst eine manuelle Freigabe überträgt es in die Produktion. Das ergänzt [ADR-0008](0008-netcup-hosting.md) und die Release-Grundsätze aus [ADR-0004](0004-ausfuehrbare-basis.md).

## Entscheidungskriterien

- Ein nachweisbar geprüftes, unverändertes Artefakt je Release.
- Getrennte Datenbanken, Sitzungen, Geheimnisse und Feature-Freigaben.
- Begrenzter Produktionszugriff und Wiederherstellung ohne automatischen Datenverlust.

## Erwogene Optionen

| Option | Vorteile | Nachteile |
| --- | --- | --- |
| Artefakt-Promotion über getrennte Compose-Projekte | Geringer Aufwand, klare Daten- und Konfigurationsgrenzen | Kurze Unterbrechung beim App-Neustart |
| Blue-Green-Produktion mit gemeinsamem Produktions-Datenbestand | Schneller Wechsel der laufenden Version | Mehr RAM, beide Versionen müssen schema-kompatibel sein |
| Getrennte VPS | Stärkere Isolation und unabhängige Ressourcen | Zusatzkosten und Betriebsaufwand |

## Entscheidung und Begründung

Empfohlen ist die Artefakt-Promotion. Für frühe 0.x-Entwicklung laufen schnelle Prüfungen bei Änderungen; vollständige Release-Tests starten bewusst für gebündelte Stände auf main. Das Quality Gate gibt Staging nur bei ausdrücklichem Auftrag frei. Die Kompatibilitätsprüfung baut den Server aus der tatsächlich produktiven Revision neu. Sie prüft nicht das bytegleiche frühere Produktionsartefakt. Die Produktion übernimmt nur das dort erfolgreich abgenommene Artefakt nach manueller Freigabe und prüft die Baseline erneut auf dem Server. Kein Tausch von Datenbanken oder Konfigurationsdateien. Ein separates Compose-Projekt nutzt nur den vorhandenen HTTPS-Proxy. Staging bleibt mit zusätzlichen Zugangsdaten geschützt.

Umgebungsabhängige Feature Flags können eine Nutzung in der Produktion deaktivieren, ohne das Release zurückzunehmen. Sie ersetzen weder Autorisierung noch Sicherheitsprüfungen. Konfiguration bleibt je Umgebung auf dem Server. Die fachliche Flag-Auswertung gehört zu [AUTH-15](https://github.com/NeloBorcram/Jausi/issues/333).

## Folgen

- Produktion sichert ihre Daten vor jeder Promotion oder Rückkehr zur vorherigen Version.
- Der automatische Rückweg ist nur bei identischem Satz unveränderter Flyway-Migrationen zulässig.
- Neue Migrationen benötigen einen dokumentierten Wiederherstellungsplan und eine einmalige serverseitige Freigabe für beide Artefakte. Geänderte oder entfernte Migrationen bleiben gesperrt. Die Freigabe erlischt nach 30 Minuten oder erfolgreicher Sicherung vor der Promotion.
- Keycloak erfordert später getrennte Realms bzw. Instanzen mit eigenen Datenbanken und Zugangsdaten.
- Staging kann bei knappen Ressourcen gestoppt werden; Datenbank-Volumes bleiben erhalten.

## Bestätigung

Die technischen Prüfungen, Ergebnisse und noch offenen Punkte stehen im [Betriebsablauf](../team/staging-release.md#abnahme-vor-freigabe). Teamfreigabe unter [T20](../team/teamfragen.md#offen) erforderlich.

## Erneute Prüfung und Referenzen

Bei Lastproblemen, Bedarf an ausfallfreiem Wechsel oder inkompatiblen Migrationen neu bewerten. [GitHub-Environments](https://docs.github.com/en/actions/concepts/workflows-and-actions/deployment-environments) · [Compose-Netzwerke](https://docs.docker.com/reference/compose-file/networks/).
