# Identity-Grundgerüst (Entwurf)

Eigenständiger Keycloak-Dienst für Jausi und spätere Studienprojekte. Die zentrale Anmeldung bleibt standardmäßig deaktiviert. Der bestehende [Staging-Ablauf](staging-release.md) gilt weiterhin. Keycloak vor Freigabe ausschließlich in einer getrennten Testumgebung mit eigenen Datenbanken betreiben.

## Abnahme vor Produktivbetrieb

| Fall | Erwartung |
| --- | --- |
| E-Mail-Registrierung | Ohne Verifikation kein fachliches Konto; nach Verifikation dieselbe ID bei jeder Anmeldung |
| Google | Anmeldung und Registrierung über Keycloak; Google-Identität ohne verifizierte E-Mail nicht akzeptiert |
| Legacy-Migration | Nur explizit aus gültiger alter Sitzung; gleiche verifizierte E-Mail nötig; fachliche ID und Daten bleiben erhalten; alter Passwortlogin danach ungültig |
| Kollision | Gleichlautende E-Mail ohne Migrationsnachweis verbindet keine Konten; abweichender Issuer/Subject niemals als bestehende Identität akzeptiert |
| Callback | Falscher State, Nonce, Issuer, Replay oder fehlendes PKCE wird abgewiesen |
| Passwort vergessen | Nur zeitlich begrenzter Einmal-Link, keine Kontoauskunft, Mailversand und Sitzungswiderruf prüfen |
| E-Mail-Änderung | Erst nach Verifikation; keine Übernahme eines anderen Kontos; Offline-Daten bleiben isoliert |
| Sitzung | CSRF, Logout, Timeout, Session-Fixation, Passwortreset, Keycloak-Sitzungswiderruf und Neustart überprüfen |
| Kontolöschung | Fachliche Daten und IdP-Identität löschen; keine Wiederherstellung durch alte Sitzung |
| Betrieb | Getrennte Backups, Rücksicherung, Admin-Zugriff, DNS/TLS und Lastmessung; keine Geheimnisse in Logs/Git |

Der Entwurf ist kein Ersatz für diese Prüfungen. Die lokal verwaltete Anmeldung bleibt standardmäßig aktiv.

## Release-Abnahme ohne zentrale Anmeldung

- Auf dem Feature-Branch den manuellen vollständigen App-CI-Lauf starten. Er baut das JAR und prüft es im Browser ohne Deployment.
- Vor dem Merge den Sicherungs- und Rückweg für die neue Flyway-Migration abstimmen. Auch ohne zentrale Anmeldung ändert sie das Datenbankschema.
- Nach Merge und grünem Staging-Deployment Registrierung, erneute Anmeldung, Abmeldung, Kontolöschung und Persistenz über einen Neustart mit Testdaten prüfen.
- Produktion nicht automatisch übernehmen. Der Rückweg auf ein JAR mit anderem Migrationssatz ist gesperrt. Eine Rücksicherung vor der Migration kann zwischenzeitliche Änderungen verlieren. Daher vor Promotion einen abgestimmten Wiederherstellungsplan in einer separaten Datenbank testen.

## Einrichtung des separaten Identity-Tests

1. Separaten Test-VPS bzw. eine getrennte Testinstanz mit eigenen Hostnamen, Zertifikaten und Datenbanken vorbereiten. Das Overlay bindet einen eigenen Caddy an Ports 80 und 443. Es darf nicht neben dem bestehenden gemeinsamen Proxy auf demselben Host gestartet werden. Ohne abgesprochenen Proxy-Umbau bleiben bestehendes Staging und Produktion unverändert.
2. Google Cloud Console: OAuth-Webanwendung mit Redirect-URI `https://<AUTH_HOST>/realms/<IDENTITY_REALM>/broker/google/endpoint` einrichten. Für Testmodus die Testnutzer hinzufügen. Kein Nutzerpasswort an Jausi geben.
3. Den eingerichteten Brevo-Relay `smtp-relay.brevo.com:587` mit STARTTLS nutzen. Den vereinbarten Absender (noreply der Jausi-Domain) in `SMTP_FROM` setzen. Domänenauthentifizierung und Zustellung noch prüfen; bei Testversand nur freigegebene Testempfänger verwenden. SMTP-Zugang, Bootstrap-Admin, getrennte DB-Passwörter und Client-Secret in einer privaten Datei gemäß [.env.example](../../infra/identity/.env.example) setzen. Je Umgebung eigene Zugangsdaten verwenden. Keine Geheimnisse ins Repository kopieren.
4. App-Artefakt aus dem Feature-Branch für den Test bauen und als `infra/netcup/app.jar` bereitstellen. Nur auf der getrennten Instanz die Compose-Konfiguration prüfen und starten:

   ```sh
   docker compose -p jausi-identity-test --env-file infra/identity/.env \
     -f infra/netcup/compose.yml -f infra/identity/compose.override.yml config --quiet
   docker compose -p jausi-identity-test --env-file infra/identity/.env \
     -f infra/netcup/compose.yml -f infra/identity/compose.override.yml up -d
   ```

5. Der Realm-Import wirkt bei einer neuen Identity-Datenbank. Bestehende Realms werden durch den Startup-Import **nicht** überschrieben. Änderungen später administrativ bzw. mit einer kontrollierten Migration versionieren. Die Admin-Routen sind hinter Caddy öffentlich gesperrt; für Administration die Keycloak-CLI innerhalb des Containers über einen geschützten SSH-Zugang nutzen. Bootstrap-Konto nach Einrichtung durch persönliche Administratorkonten ersetzen und Zugangsdaten rotieren.

## Grenzen des aktuellen Entwurfs

- E-Mail-Registrierung, Verifikation, Passwortreset und Google sind im Realm konfiguriert; echte Zustellung, Verknüpfungsverhalten und Google-Callback müssen noch getestet werden.
- Ein bestehendes Konto benötigt zunächst den alten Login, dann die explizite Verknüpfung. Bei erfolgreicher Bindung wird der lokale Hash entfernt; alte lokale Sitzungen können keine fachlichen Daten mehr abrufen. Eine Rückmigration erfordert einen abgestimmten Wiederherstellungsplan.
- Lokaler Logout löscht die Jausi-Sitzung, die nächste OIDC-Anmeldung fordert eine neue Anmeldung an. Zentraler Logout, Backchannel-Logout und globale Sitzungswiderrufe sind nicht implementiert.
- Geänderte verifizierte E-Mail-Adressen werden bis zur stabilen Offline-Kontoidentität abgewiesen. Kontolöschung für verknüpfte Konten ist noch nicht verfügbar; dies ist ein zwingender Cutover-Blocker.
- Für weitere Studienprojekte denselben Dienst mit eigenem Client (exakte Redirects), eigener App-Datenbank und bei abweichenden Vertrauensgrenzen eigenem Realm verwenden. Kein gemeinsam genutztes Client-Secret.
- Vor der Freigabe Ressourcen messen, Sicherheitsupdates der gepinnten Images prüfen und beide Datenbanken unabhängig sichern und wiederherstellen.
