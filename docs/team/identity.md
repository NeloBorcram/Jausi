# Identity: Einrichtung und Abnahme

Gehostete Umgebungen verwenden Keycloak mit getrennten Datenbanken; private Installation nutzt lokale Anmeldung. [Release-Stand](projektstatus.md). Einrichtung nur für eine neue Staging-Instanz; bestehende nicht erneut bootstrappen.

## Abnahme vor Produktivbetrieb

| Fall | Erwartung |
| --- | --- |
| E-Mail-Registrierung | Ohne Verifikation kein fachliches Konto; nach Verifikation dieselbe ID bei jeder Anmeldung |
| Google | Anmeldung und Registrierung über Keycloak; Google-Identität ohne verifizierte E-Mail nicht akzeptiert |
| Legacy-Migration | Explizite Übernahme aus alter Sitzung; gleiche oder ausdrücklich neue verifizierte E-Mail; fachliche ID und Daten bleiben erhalten |
| Kollision | Gleichlautende E-Mail ohne Migrationsnachweis verbindet keine Konten; abweichender Issuer/Subject niemals als bestehende Identität akzeptiert |
| Callback | Falscher State, Nonce, Issuer, Replay oder fehlendes PKCE wird abgewiesen |
| Passwort vergessen | Nur zeitlich begrenzter Einmal-Link, keine Kontoauskunft, Mailversand und Sitzungswiderruf prüfen |
| E-Mail-Änderung | Erst nach Verifikation; keine Übernahme eines anderen Kontos; Offline-Daten bleiben isoliert |
| Sitzung | CSRF, Logout, Timeout, Session-Fixation, Passwortreset, Keycloak-Sitzungswiderruf, Neustart und parallele Speicherung nach lokalem Widerruf prüfen |
| Kontolöschung | Fachliche Daten und IdP-Identität löschen; keine Wiederherstellung durch alte Sitzung |
| Betrieb | Getrennte Backups, Rücksicherung, Admin-Zugriff, DNS/TLS und Lastmessung; keine Geheimnisse in Logs/Git |

## Einrichtung in Staging

1. DNS: `auth-staging.jausi.at` auf VPS-IPv4 setzen. `auth.jausi.at` bleibt reserviert. Staging-App und Keycloak teilen bereits `jausi-staging-edge`.

   Für den späteren Produktionswechsel `compose.production-app-identity.yml` nach dem Proxy-Overlay opt-in laden. Nur die App zusätzlich mit `jausi-production-edge` verbinden. Die Identity-Datenbank bleibt isoliert; keine automatische Aktivierung.
2. Nach Review bei gesundem Staging eigene SMTP-Daten (Brevo STARTTLS, Port 2525) und DB-, Admin-, Client-Secrets hinterlegen. Nur freigegebene Testempfänger.

   ```bash
   sudo install -d -m 0700 /opt/jausi-staging-identity
   sudo install -m 0600 -o root -g root infra/identity/staging.env.example /opt/jausi-staging-identity/.env
   sudoedit /opt/jausi-staging-identity/.env
   sudo bash infra/identity/bootstrap-staging.sh
   ```

   Vorlage einmal verwenden; Secrets: `openssl rand -hex 32`. Keine Änderung an App oder Produktionsdaten; Google bleibt aus.

3. TLS und exakten OIDC-Issuer prüfen. Ohne Staging-Passwort: Anmeldung 401, Admin/Master-Realm 404.

   ```bash
   curl -fsS https://auth-staging.jausi.at/realms/jausi/.well-known/openid-configuration
   curl -sS -o /dev/null -w '%{http_code}\n' https://auth-staging.jausi.at/admin/
   ```

4. Danach unter Release-Lock `/opt/jausi-staging/app.env` sichern und ergänzen. Client-Secret exakt aus privater Identity-Konfiguration übernehmen.

   ```dotenv
   SPRING_PROFILES_ACTIVE=identity
   OIDC_ISSUER_URI=https://auth-staging.jausi.at/realms/jausi
   OIDC_CLIENT_ID=jausi
   OIDC_REDIRECT_URI=https://app-staging.jausi.at/login/oauth2/code/keycloak
   OIDC_CLIENT_SECRET=
   ```

   Nur `staging-app` mit `docker compose up -d --no-deps --force-recreate staging-app` neu erstellen. Anmeldung und E-Mail-Flows mit Testkonten prüfen. Bei Startfehler Konfiguration unter demselben Lock zurückspielen und Staging-App neu erstellen. Verknüpfte Konten bleiben extern gebunden.

5. Realm-Import wirkt nur bei einer neuen Identity-Datenbank. Bestehende Realms nicht überschreiben. Admin-Routen sind öffentlich gesperrt; Admin-CLI im Container über geschütztes SSH nutzen. Bootstrap-Konto durch persönliche Administratorkonten ersetzen.

## Darstellung in Staging

- Das Bootstrap-Skript installiert das Jausi-Theme aus dem Repository und startet nur Keycloak neu. Keine Realm-Datenbank überschreiben.
- Nach dem Start die Admin-CLI im Container anmelden. Den privaten temporären CLI-Kontext danach entfernen.

  ```bash
  sudo docker exec -it jausi-staging-identity-staging-keycloak-1 bash -c 'umask 077; mkdir -p -m 700 /tmp/jausi-kcadm; /opt/keycloak/bin/kcadm.sh config credentials --config /tmp/jausi-kcadm/config --server http://127.0.0.1:8080 --realm master --user jausi-staging-admin'
  sudo python3 infra/identity/apply-staging-theme.py
  sudo docker exec jausi-staging-identity-staging-keycloak-1 rm -f /tmp/jausi-kcadm/config
  ```

- Das Skript setzt beide Themes, macht Vor- und Nachname optional und sichert die Konfiguration. E-Mail-Verifizierung und andere Validatoren bleiben unverändert.
- Rückweg: CLI erneut anmelden und das Skript mit `--restore` und dem ausgegebenen Sicherungspfad aufrufen. Danach CLI-Kontext entfernen.
- Abnahme auf Smartphone und Desktop: Anmeldung, Registrierung ohne Namen, Verifikationsmail, Passwortreset, Sprachwechsel, Fehlermeldungen, Tastaturfokus und bestehende Konten. Google bleibt bis zur separaten Einrichtung deaktiviert.

## Google in Staging

Separaten OAuth-Webclient mit Redirect `https://auth-staging.jausi.at/realms/jausi/broker/google/endpoint` erstellen. Admin-CLI anmelden; Client-ID und Secret interaktiv eingeben:

```bash
sudo python3 infra/identity/configure-staging-google.py
```

Admin-Tunnel schließen: `sudo python3 infra/identity/update-broker-proxy.py staging` (bzw. `production-prepared`, ohne Veröffentlichung). CLI anmelden, `sudo python3 infra/identity/google_readiness.py` ausführen, Staging-Login prüfen, CLI löschen.

## Wartung

- Vor Änderungen: `sudo python3 infra/identity/backup.py staging` bzw. `production` sichert privat und getrennt unter Release-Lock. Archivprüfung ersetzt keine Rücksicherung. Zeitplan, Aufbewahrung, verschlüsselte externe Kopien und gemeinsame Rücksicherung bleiben offen.
- Für Abschaltung erst die Staging-App auf die alte Konfiguration zurückstellen. Dann unter Release-Lock den ursprünglichen Inhalt von `infra/netcup/staging.caddy` in die bestehende Proxy-Datei schreiben, Caddy validieren und neu laden. Identity-Stack stoppen, Volume behalten.
- Der Release-Lock ist `/run/lock/jausi-release.lock`. Keine parallelen Änderungen am gemeinsamen Proxy.

## Grenzen des aktuellen Entwurfs

- E-Mail-Registrierung, Verifikation und Passwortreset wurden in Staging manuell geprüft. Jeder neue Release benötigt die [vollständige Abnahme](production-readiness.md).
- Kontoübernahme nach ausdrücklicher Auswahl und Legacy-Login. In den Kontoeinstellungen zeigt Jausi die zentrale Verknüpfung oder einen gescheiterten Übernahmestart an. Eine neue verifizierte Adresse benötigt frischen Passwortnachweis ([ADR-0012](../adr/0012-legacy-email-reservierung.md)). Verknüpfung entfernt den lokalen Hash und sperrt alte Sitzungen. Rückmigration erfordert einen Wiederherstellungsplan.
- Lokaler Logout beendet die Jausi-Sitzung. Der private Backchannel-Endpunkt kann verknüpfte Sitzungen mit gültig signierten Logout-Tokens widerrufen. Freigabe und zentraler Logout aller Sitzungen stehen noch aus; siehe [ADR-0016](../adr/0016-live-sitzungspruefung.md).
- Live-Sitzungsprüfung ([ADR-0016](../adr/0016-live-sitzungspruefung.md)) im gehosteten Betrieb; strikter Modus ohne Live-Quelle verhindert App-Start. Unbestätigte Sitzungen: 401.
- Adressänderungen verknüpfter Konten bleiben gesperrt. Adressersetzung benötigt weiter die Altclient-Abnahme. Vor Produktion muss ADR-0012 freigegeben sein: Das Schema reserviert Altadressen auch bei deaktivierter zentraler Anmeldung. Kontolöschung benötigt Live-Abnahme.
- Für weitere Studienprojekte denselben Dienst mit eigenem Client (exakte Redirects), eigener App-Datenbank und bei abweichenden Vertrauensgrenzen eigenem Realm verwenden. Kein gemeinsam genutztes Client-Secret.
- Vor der Freigabe Ressourcen messen, Sicherheitsupdates der gepinnten Images prüfen und beide Datenbanken unabhängig sichern und wiederherstellen.
