# Privater Host-Collector (optionale Vorbereitung)

Der Collector ist eine vorgeschlagene, noch nicht aktivierte Ergänzung zum bestehenden Betrieb.
Er liest Linux-Metriken, feste Compose-Labels und Zeitpunkte abgeschlossener Sicherungsarchive.
Die Ausgabe enthält keine Container-Namen, IDs, Logs, Variablen oder Zugangsdaten.
Die App benötigt keinen Docker-Socket und keine Netzwerkverbindung zum Collector.

Vor einer Installation: ADR-0043 und Teamfrage T33 prüfen; aktuelle RAM-/Disk-Reserve und
Backup prüfen. Die bestehende geschützte Wartung bleibt deaktiviert. Installation erfordert
eine eigenständige autorisierte Host-Administratorsitzung, keine Release-SSH-Erweiterung.

## Geplante Installation (nach Freigabe)

- Auf dem Netcup-Host `collect.py` als root:root (0644) nach
  `/usr/local/lib/jausi-monitor/collect.py` installieren.
- `/var/lib/jausi-monitor` als root:10001 (0750) erstellen und die beiden Systemd-Dateien
  als root:root (0644) nach `/etc/systemd/system/` installieren.
- `systemctl daemon-reload`; den Dienst einmal starten und kontrollieren, dass die JSON-Datei
  mit root:10001 (0640) entsteht und keine zusätzlichen Felder enthält. Anschließend den Timer aktivieren.
- Die Produktions-Compose-Konfiguration um den schreibgeschützten Verzeichnis-Mount aus
  `compose.production-monitoring.yml` ergänzen. Vor dem Neustart das vollständige Compose-Modell
  prüfen und den Mount dauerhaft in das effektive Release-Compose-Modell aufnehmen.
- Staging erhält standardmäßig **keine** Hostdaten aus Produktion. Der separate Staging-Mount
  ist nur für ausdrücklich gleichwertig berechtigte Administrationsumgebungen vorbereitet.
- Im Admin-Überblick den Systemstatus prüfen und nach drei Minuten ohne neue Messung den
  unbekannten Hostzustand verifizieren. Docker-Status RUNNING ist keine Funktionsprüfung.
- Sicherungszeitpunkte stammen ausschließlich aus abgeschlossenen `.dump`-Archiven der
  vorhandenen geprüften Backup-Skripte; eine Wiederherstellungsprüfung bleibt getrennt.

Rückweg: Timer stoppen und deaktivieren, Compose-Mount entfernen und App kontrolliert neu
erstellen; kein Löschen von App- oder Datenbankdaten. Der öffentliche GitHub-Monitor
läuft unabhängig weiter.
