# Privat selbst hosten

**Kurzfassung:** Die separate `compose.selfhost.yml` nutzt nur die App und PostgreSQL. Die App bleibt standardmäßig auf dem eigenen Rechner erreichbar; keine Verbindung zu Keycloak oder zum Jausi.at-Betrieb. Docker Compose v2 genügt, Java und Node müssen nicht auf dem Rechner installiert sein.

1. Repository klonen. `.env.example` nach `.env` kopieren. Ein eigenes langes, zufälliges Datenbankpasswort eintragen; Datei nur für den Betreiber lesbar halten.
2. Starten und auf den Gesundheitsstatus warten:

```bash
docker compose -f compose.selfhost.yml up -d --build --wait
```

3. [localhost:8080](http://localhost:8080) öffnen oder den Port in `.env` anpassen. Konto anlegen, anmelden, persönliche Daten verwalten und Konto löschen. Keine Demo-Daten.
4. Stoppen oder auf eine neue geprüfte Revision aktualisieren:

```bash
docker compose -f compose.selfhost.yml down
docker compose -f compose.selfhost.yml up -d --build --wait
```

Das benannte Datenbankvolume bleibt erhalten. Vor Updates separat sichern; `down -v` löscht es. Das Passwort nicht einfach nach Initialisierung ändern. Für mehrere Instanzen unterschiedliche Projektnamen (`-p`) und Ports verwenden.

Nur privat betreiben: Anmeldung ist lokal, Registrierung offen, keine Mailprüfung, Rücksetzung oder privilegierte Benutzerverwaltung. Ein öffentlich erreichbarer Dienst benötigt eine eigene Sicherheits- und Datenschutzprüfung. Bei Zugriff über einen vertrauenswürdigen HTTPS-Reverse-Proxy sichere Sitzungscookies aktivieren (`JAUSI_SECURE_COOKIE=true`). Datenbank niemals veröffentlichen.
