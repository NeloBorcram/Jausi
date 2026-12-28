---
status: "vorgeschlagen"
datum: "2026-12-28"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0040: Geschützte VPS-Wartung

## Kontext und Fragestellung

Staging und Produktion teilen einen VPS. Ein Neustart betrifft beide Umgebungen. ADR-0024 erlaubt nur eingeschränkte Staging-Aktionen; NFR-06 verlangt geschützte Daten und Zugänge.

## Entscheidungskriterien

- Keine Erweiterung des bestehenden Staging-Schlüssels.
- Sicherungen beider App- und Identity-Datenbanken vor einer Unterbrechung.
- Keine gleichzeitige GitHub-Auslieferung, kein erzwungenes Ausschalten.
- Eindeutige Abnahme nach dem Neustart, ohne Zugangsdaten oder Rohlogs.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Manuelles SCP und SSH | Kein neuer Dienstzugang | Wiederholte Handarbeit |
| Begrenzter Wartungsschlüssel und SCP-Freigabe | Nachvollziehbar und mobil | Neuen Schlüssel einmalig installieren |
| Automatisches SCP-API-Konto | Vollständig automatisierter Powercycle | Umfang der Berechtigungen und API-Vertrag nicht bestätigt |

## Entscheidung und Begründung

Empfohlen wird ein separater Workflow mit eigener geschützter Umgebung und festem SSH-Dispatcher. Er bietet `verify-vps`, `restart-vps` und `powercycle-vps`. Der bestehende Operations-Schlüssel bleibt unverändert. Zwei explizite Aktivierungs-Secrets und Betreiberfreigabe sind nötig; fehlende Werte sperren die Wartung.

Der Workflow nutzt dieselbe GitHub-Parallelitätsgruppe wie die Release-Workflows. Der Dispatcher nutzt den Release- und Legacy-Deployment-Lock während der Sicherungen. Ein Betriebssystem-Neustart wird verzögert über systemd ausgelöst. Beim Powercycle wartet der Workflow nach den Sicherungen auf den Betreiber im SCP. Ein geänderter Boot-Identifier belegt einen Neustart, nicht das vollständige Ausschalten; der Betreiber prüft den KVM-Hinweis im SCP.

## Folgen

- Keine SCP-Zugangsdaten in GitHub; der API-Powercycle bleibt bis zur Prüfung eines minimal privilegierten Zugangs manuell.
- Bei fehlenden Sicherungen oder ungesunder Ausgangslage kein Neustart.
- Nach dem Start werden Datenbanken, App, Identity-Endpunkte und Sicherungstimer geprüft.
- Keine parallele manuelle SSH-Auslieferung oder Wartung während des Workflows. GitHub kann wartende Aufträge ersetzen; vor Ausführung die Warteschlange prüfen. Bei Abbruch keine SCP-Aktion ausführen, sondern den Zustand privat prüfen.

## Bestätigung

Tests simulieren feste Befehle, verweigerte Freigaben, fehlgeschlagene Sicherungen, unveränderte Boot-Identifier und fehlerhafte Gesundheitsprüfungen. Live-Abnahme erst nach Review und gesonderter Betreiberfreigabe.

## Erneute Prüfung und Referenzen

[ADR-0024](0024-mobile-betrieb.md), [Netcup SCP-Steuerung](https://www.netcup.com/en/helpcenter/documentation/server/control), [SCP REST API](https://www.netcup.com/en/helpcenter/documentation/server/rest-api). Neu bewerten, wenn Netcup nachweislich einen servergebundenen Zugang mit passenden Rechten anbietet.

## Einrichtung nach Review

1. Umgebung `netcup-maintenance` mit main als einzigem Branch, Manuel als Pflicht-Reviewer und ohne Admin-Bypass anlegen. Beide Aktivierungs-Secrets auf `false` setzen.
2. Eigenen Ed25519-Schlüssel erzeugen. Nur den privaten Wartungsschlüssel in dieser Umgebung als `NETCUP_MAINTENANCE_SSH_KEY` hinterlegen. Die geprüften SSH-Hostvariablen übernehmen.
3. Aus geprüftem Checkout auf dem VPS `sudo python3 infra/netcup/install-maintenance.py ~/jausi-maintenance.pub` ausführen. Der Installer setzt den lokalen Schalter `/etc/jausi/maintenance-enabled` auf `false`.
4. Erst bei gesonderter Betreiberfreigabe den lokalen Schalter sowie beide Environment-Secrets explizit auf `true` setzen. Das bestehende Operations-Environment nicht ändern.
5. In Actions zuerst `verify-vps` wählen. Bei den unterbrechenden Aktionen den Ausfall beider Umgebungen bestätigen. Für den Powercycle auf die Meldung READY warten, erst dann im SCP aus- und einschalten. Nach Start den KVM-Hinweis prüfen.
6. Bei Fehler oder Zeitüberschreitung im SCP prüfen. Wiederholungen eines unterbrechenden Workflow-Laufs sind gesperrt; ein erneuter Auftrag braucht eine neue Freigabe. Für eine Live-Abnahme sind ein vollständiger Sicherungs- und Wiederanlaufnachweis erforderlich.
