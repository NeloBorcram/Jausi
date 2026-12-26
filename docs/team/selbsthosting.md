# Privat selbst hosten

**Kurzfassung:** Die separate `compose.selfhost.yml` nutzt nur die App und PostgreSQL. Die App bleibt standardmäßig auf dem eigenen Rechner erreichbar; keine Verbindung zu Keycloak oder zum Jausi.at-Betrieb. Docker Compose v2 genügt, Java und Node müssen nicht auf dem Rechner installiert sein.

1. Repository forken oder klonen (Startbefehle im [README](../../README.md#privat-selbst-hosten)). `.env.example` nach `.env` kopieren. Ein eigenes langes, zufälliges Datenbankpasswort eintragen; Datei nur für den Betreiber lesbar halten.
2. Starten und auf den Gesundheitsstatus warten:

```bash
docker compose -f compose.selfhost.yml up -d --build --wait
```

3. [localhost:8080](http://localhost:8080) öffnen oder den Port in `.env` anpassen. Konto anlegen, anmelden, persönliche Daten verwalten und Konto löschen. Keine Demo-Daten, kein automatisch angelegter Owner.
4. Stoppen oder vor einem Update sichern und auf eine neue geprüfte Revision wechseln:

```bash
docker compose -f compose.selfhost.yml down
docker compose -f compose.selfhost.yml up -d --build --wait
```

Das benannte Datenbankvolume bleibt erhalten. Vor Updates separat sichern und Rücksicherung auf einer Testinstanz prüfen; `down -v` löscht das Volume. Das Passwort nicht einfach nach Initialisierung ändern. Für mehrere Instanzen unterschiedliche Projektnamen (`-p`) und Ports verwenden.

Nur privat betreiben: Anmeldung ist lokal, Registrierung offen, keine Mailprüfung, Rücksetzung oder privilegierte Benutzerverwaltung. Ein Bootstrap-Owner mit individuellem Initialpasswort, erzwungenem Wechsel und dauerhafter Deaktivierung bei Owner-Übergabe oder IdP-Wechsel ist in [#579](https://github.com/NeloBorcram/Jausi/issues/579) geplant. Bis dahin lokale Admin-Funktionen nur als synthetische Leseansicht im Entwicklungs-Mock (siehe README). Ein öffentlich erreichbarer Dienst benötigt eine eigene Sicherheits- und Datenschutzprüfung. Bei Zugriff über einen vertrauenswürdigen HTTPS-Reverse-Proxy sichere Sitzungscookies aktivieren (`JAUSI_SECURE_COOKIE=true`). Datenbank niemals veröffentlichen.

Die [VPS-Anleitung](netcup-vps.md) gilt für Jausi.at und ist keine Voraussetzung. Die private Installation verwendet eigene Daten und keine Deployment-Workflows oder Operations-Secrets des Originals. Die vollständige Docker-Neuinstallation und Wiederherstellung muss noch nach [#579](https://github.com/NeloBorcram/Jausi/issues/579) abgenommen werden.
