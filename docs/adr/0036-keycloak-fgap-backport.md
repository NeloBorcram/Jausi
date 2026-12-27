---
status: "vorgeschlagen"
datum: "2026-12-27"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0036: Befristeter Keycloak-FGAP-Backport

**Kurzfassung:** Die getrennten Schreibclients erhalten keine erweiterten Rechte. Ein korrigierter Keycloak-Stand soll zunächst ausschließlich im Staging erprobt werden.

## Kontext

[ADM-07](https://github.com/NeloBorcram/Jausi/issues/373) und [ADR-0032](0032-begrenzter-identitaetssupport.md). Keycloak 26.8.4 verweigert dem Rollenclient das Lesen eines Testkontos trotz gültiger Berechtigungen. [Keycloak #50740](https://github.com/keycloak/keycloak/issues/50740) beschreibt eine fehlerhafte Auswertung verschiedener Berechtigungsbereiche derselben Ressourcenart.

## Alternativen

| Option | Bewertung |
| --- | --- |
| Auf korrigierte offizielle Version warten | Geringster Wartungsaufwand, Verwaltung bleibt vorläufig eingeschränkt |
| Schreibclients umfassend berechtigen | Widerspricht der Trennung von Rollenverwaltung und Support |
| Offiziellen Fix gezielt übernehmen | Begrenzter Eingriff, temporäre eigene Image-Erstellung |

## Empfehlung

Den [Upstream-Fix #53313](https://github.com/keycloak/keycloak/pull/53313) in genau eine Klasse des offiziellen Images 26.8.4 übernehmen. Keine Änderung der Berechtigungsregeln oder Identitätsdatenbank. Staging erhält einen überprüften Datenbankabzug und eine lokale Kopie der vorherigen Compose-Konfiguration. Der Installationsvorgang stellt das ursprüngliche Image wieder her, falls die Live-Prüfung fehlschlägt.

## Bestätigung

Die CI startet echtes Keycloak mit PostgreSQL ohne produktive Daten. Das unveränderte Image muss den beobachteten HTTP-403-Fehler reproduzieren. Das korrigierte Image muss die vollständige positive und negative Berechtigungsmatrix bestehen. Eine Rückkehr zum unveränderten Image muss dieselbe Datenbank wieder öffnen können. Die Staging-Freigabe ersetzt keine Teamfreigabe und keine Produktionsentscheidung.

## Erneute Prüfung

Bei der nächsten offiziellen Keycloak-Version erneut prüfen. Sobald die Korrektur enthalten ist, den temporären Build entfernen und nur das offizielle Image einsetzen.
