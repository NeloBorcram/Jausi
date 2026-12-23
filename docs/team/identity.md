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

## Einrichtung in Staging

1. DNS: `auth-staging.jausi.at` auf die VPS-IPv4 setzen. `auth.jausi.at` ist für Produktion reserviert. Noch keine Produktionsroute konfigurieren.
2. Nach Review und mit gesundem Staging auf dem VPS ein eigenes Verzeichnis anlegen. Die privaten SMTP-Daten des Brevo-Relays (STARTTLS, Port 587) und neue DB-, Admin- und Client-Secrets eintragen. Für den Test nur freigegebene Empfänger nutzen.

   ```bash
   sudo install -d -m 0700 /opt/jausi-staging-identity
   sudo install -m 0600 -o root -g root infra/identity/staging.env.example /opt/jausi-staging-identity/.env
   sudoedit /opt/jausi-staging-identity/.env
   sudo bash infra/identity/bootstrap-staging.sh
   ```

   Die Datei nur beim ersten Mal aus der Vorlage erstellen. Secrets mit `openssl rand -hex 32` erzeugen und privat speichern. Das Skript nutzt das Staging-Edge-Netz, eine separate Datenbank und lädt Caddy neu. Es startet keine zweite öffentliche Proxy-Instanz. Google bleibt deaktiviert. Es verändert weder die App-Profile noch Produktionsdaten.

3. TLS und OIDC mit gültigem Serverzertifikat prüfen. Der Issuer muss exakt dem Staging-Realm entsprechen. Ohne Staging-Passwort muss die Anmeldeseite 401 liefern; Admin und Master-Realm müssen 404 liefern.

   ```bash
   curl -fsS https://auth-staging.jausi.at/realms/jausi/.well-known/openid-configuration
   curl -sS -o /dev/null -w '%{http_code}\n' https://auth-staging.jausi.at/admin/
   ```

4. Erst danach die Jausi-App umstellen. Unter dem Release-Lock die private Staging-Datei `/opt/jausi-staging/app.env` sichern und um folgende Werte ergänzen. Das Client-Secret muss exakt dem privaten Identity-Client-Secret entsprechen.

   ```dotenv
   SPRING_PROFILES_ACTIVE=identity
   OIDC_ISSUER_URI=https://auth-staging.jausi.at/realms/jausi
   OIDC_CLIENT_ID=jausi
   OIDC_REDIRECT_URI=https://app-staging.jausi.at/login/oauth2/code/keycloak
   OIDC_CLIENT_SECRET=
   ```

   Nur `staging-app` mit `docker compose up -d --no-deps --force-recreate staging-app` neu erstellen. HTTPS, Registrierung, Verifikation, Anmeldung und Passwortreset mit Testkonten prüfen. Bei Startfehler die gesicherte App-Konfiguration unter demselben Lock zurückspielen und die Staging-App erneut erstellen. Bereits verknüpfte Konten bleiben extern gebunden; nur Testkonten verwenden.

5. Realm-Import wirkt nur bei einer neuen Identity-Datenbank. Bestehende Realms nicht überschreiben. Admin-Routen sind öffentlich gesperrt; Admin-CLI im Container über geschütztes SSH nutzen. Bootstrap-Konto durch persönliche Administratorkonten ersetzen.

## Wartung

- Vor Änderungen Identity separat mit `docker compose exec -T identity-db pg_dump -U keycloak -Fc identity` sichern; Ausgabe in eine private Datei umleiten. Rücksicherung vor Freigabe prüfen. Keine Volume-Löschung als Rückweg.
- Für Abschaltung erst die Staging-App auf die alte Konfiguration zurückstellen. Dann unter Release-Lock den ursprünglichen Inhalt von `infra/netcup/staging.caddy` in die bestehende Proxy-Datei schreiben, Caddy validieren und neu laden. Identity-Stack stoppen, Volume behalten.
- Der Release-Lock ist `/run/lock/jausi-release.lock`. Keine parallelen Änderungen am gemeinsamen Proxy.

## Grenzen des aktuellen Entwurfs

- E-Mail-Registrierung, Verifikation, Passwortreset und Google sind im Realm konfiguriert; echte Zustellung, Verknüpfungsverhalten und Google-Callback müssen noch getestet werden.
- Ein bestehendes Konto benötigt zunächst den alten Login, dann die explizite Verknüpfung. Bei erfolgreicher Bindung wird der lokale Hash entfernt; alte lokale Sitzungen können keine fachlichen Daten mehr abrufen. Eine Rückmigration erfordert einen abgestimmten Wiederherstellungsplan.
- Lokaler Logout löscht die Jausi-Sitzung, die nächste OIDC-Anmeldung fordert eine neue Anmeldung an. Zentraler Logout, Backchannel-Logout und globale Sitzungswiderrufe sind nicht implementiert.
- Geänderte verifizierte E-Mail-Adressen werden bis zur stabilen Offline-Kontoidentität abgewiesen. Kontolöschung für verknüpfte Konten ist noch nicht verfügbar; dies ist ein zwingender Cutover-Blocker.
- Für weitere Studienprojekte denselben Dienst mit eigenem Client (exakte Redirects), eigener App-Datenbank und bei abweichenden Vertrauensgrenzen eigenem Realm verwenden. Kein gemeinsam genutztes Client-Secret.
- Vor der Freigabe Ressourcen messen, Sicherheitsupdates der gepinnten Images prüfen und beide Datenbanken unabhängig sichern und wiederherstellen.
