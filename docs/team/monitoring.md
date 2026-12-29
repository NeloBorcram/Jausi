# Betriebsmonitoring

**Kurzfassung:** Unabhängige Stichproben auf GitHub, öffentliche Statusseite unter [jausi.at/status/](https://jausi.at/status/) und optionale Android-Alarme. Keine VPS-Operations oder privaten Diagnosedaten; [ADR-0043](../adr/0043-betriebsmonitoring.md).

## Externe Messung

- Workflow [Public availability monitor](../../.github/workflows/public-status.yml) auf main alle 15 Minuten und manuell. Keine SSH-Verbindung.
- `/actuator/health` muss JSON mit UP liefern. Version aus `/status-version.json` des ausgelieferten Bundles; fehlt die Datei, bleibt die Version unbekannt. Kein Auslesen der main-Version als Ersatz.
- [Statusdaten](https://raw.githubusercontent.com/NeloBorcram/Jausi/status-data/status.json) und [Atom](https://raw.githubusercontent.com/NeloBorcram/Jausi/status-data/status.atom) im separaten Datenbranch. Keine privaten Daten, kein Commit auf main. Die bestehende Pages-Auslieferung aus develop bleibt unabhängig.
- Sichtbare Daten: Zeitpunkt, Status, Version, Latenz, 30-Tage-Stichprobenquote und Anzahl, bestätigte Statuswechsel. Zwei nahe Stichproben bestätigen einen Wechsel; nach 45 Minuten ohne aktuelle Messung ist der Status unbekannt.
- GitHub Actions bietet keinen garantierten Zeitplan. Bei fehlenden Stichproben oder GitHub-Ausfall nicht von funktionsfähigem Dienst ausgehen.

## Android

Option: [ntfy](https://ntfy.sh/) für Android, [Quellcode](https://github.com/binwiederhier/ntfy). Ein eigener oder zugriffsgeschützter HTTPS-Topic mit Schreibtoken ist Voraussetzung. Repository-Secrets `JAUSI_STATUS_NTFY_URL` (vollständiger Topic) und `JAUSI_STATUS_NTFY_TOKEN` (Publish-Token) setzen. Den Topic in der App mit separaten Leserechten abonnieren. Ohne beide Secrets wird nichts gesendet. Keine öffentlichen Topics mit ungeschütztem Schreibzugriff; kein Token im Link, Repo oder Statusfeed. Alarmtext enthält nur Verfügbarkeit und den öffentlichen Statuslink.

Alternativ einen Atom-fähigen Reader nutzen; das funktioniert ohne Geheimnisse, Benachrichtigungen hängen vom Abrufintervall ab. Kein Claim über Zustellung ohne Geräteabnahme.

## Private Infrastruktur (Vorschlag)

Netcup-SCP liefert CPU, Disk-I/O und Verkehr. Beszel-Hub und Agent für Host- und Container-Zeitreihen; Uptime Kuma auf einem unabhängigen Host (z. B. NAS) für weitere Dienste. Agent-Verbindung privat, keine Docker-Socket-Freigabe an Jausi, keine öffentlichen Admin-Endpunkte. PostgreSQL und Keycloak bleiben intern. Backup-Erfolg aus dem geprüften Sicherungslauf, nicht nur Dateiexistenz. Installation erst nach Betriebsfreigabe; bestehende Workflow-Gates und deaktivierte VPS-Wartung nicht ändern.

## Rückweg

Statusworkflow deaktivieren, falls das Monitoring pausieren soll. Die Seite kennzeichnet alte Daten als unbekannt. Entfernen optionaler Status-Secrets beendet den Versand. Die App, ihr Login und Datenbank bleiben unverändert.
