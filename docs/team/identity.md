# Identity-Grundgerüst (Entwurf)

Keycloak für Jausi und spätere Studienprojekte. Vor Freigabe nur in Staging mit eigenen Datenbanken betreiben; die zentrale Anmeldung bleibt standardmäßig deaktiviert. Der [Staging-Ablauf](staging-release.md) gilt.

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
| Sitzung | CSRF, Logout, Timeout, Session-Fixation, Passwortreset, Keycloak-Sitzungswiderruf und Neustart überprüfen |
| Kontolöschung | Fachliche Daten und IdP-Identität löschen; keine Wiederherstellung durch alte Sitzung |
| Betrieb | Getrennte Backups, Rücksicherung, Admin-Zugriff, DNS/TLS und Lastmessung; keine Geheimnisse in Logs/Git |

## Einrichtung in Staging

1. DNS: `auth-staging.jausi.at` auf die VPS-IPv4 setzen. `auth.jausi.at` ist für Produktion reserviert. Noch keine Produktionsroute konfigurieren.
2. Nach Review und mit gesundem Staging auf dem VPS ein eigenes Verzeichnis anlegen. Die privaten SMTP-Daten des Brevo-Relays (STARTTLS, Port 2525 auf Netcup) und neue DB-, Admin- und Client-Secrets eintragen. Für den Test nur freigegebene Empfänger nutzen.

   ```bash
   sudo install -d -m 0700 /opt/jausi-staging-identity
   sudo install -m 0600 -o root -g root infra/identity/staging.env.example /opt/jausi-staging-identity/.env
   sudoedit /opt/jausi-staging-identity/.env
   sudo bash infra/identity/bootstrap-staging.sh
   ```

   Vorlage nur einmal verwenden. Secrets mit `openssl rand -hex 32` erzeugen. Bootstrap ändert keine App-Profile oder Produktionsdaten. Google bleibt deaktiviert.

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

Einen separaten OAuth-Webclient mit Redirect `https://auth-staging.jausi.at/realms/jausi/broker/google/endpoint` erstellen. Die geprüfte Bootstrap-Version ergänzt die Broker-Routen. Erneut die Admin-CLI anmelden. Client-ID und Secret aus dem Passwortmanager interaktiv eingeben:

```bash
sudo python3 infra/identity/configure-staging-google.py
```

Danach den CLI-Kontext entfernen. Google-Anmeldung, E-Mail-Verifikation und Kollisionen prüfen. Keine automatische Kontoverknüpfung allein aufgrund gleicher E-Mail-Adressen.

## Wartung

- Vor Änderungen: `sudo python3 infra/identity/backup.py staging` bzw. `production` sichert privat und getrennt unter Release-Lock. Archivprüfung ersetzt keine Rücksicherung. Zeitplan, Aufbewahrung, verschlüsselte externe Kopien und gemeinsame Rücksicherung bleiben offen.
- Für Abschaltung erst die Staging-App auf die alte Konfiguration zurückstellen. Dann unter Release-Lock den ursprünglichen Inhalt von `infra/netcup/staging.caddy` in die bestehende Proxy-Datei schreiben, Caddy validieren und neu laden. Identity-Stack stoppen, Volume behalten.
- Der Release-Lock ist `/run/lock/jausi-release.lock`. Keine parallelen Änderungen am gemeinsamen Proxy.

## Grenzen des aktuellen Entwurfs

- E-Mail-Registrierung, Verifikation und Passwortreset wurden in Staging manuell geprüft. Verknüpfung, E-Mail-Änderung und Google-Callback bleiben zu prüfen.
- Kontoübernahme nach ausdrücklicher Auswahl und Legacy-Login. Eine neue verifizierte Adresse benötigt frischen Passwortnachweis ([ADR-0012](../adr/0012-legacy-email-reservierung.md)). Verknüpfung entfernt den lokalen Hash und sperrt alte Sitzungen. Rückmigration erfordert einen Wiederherstellungsplan.
- Lokaler Logout beendet die Jausi-Sitzung. Der Backchannel-Prüfer akzeptiert nur gültig signierte, kurzlebige Logout-Tokens mit Sitzungs-ID. Endpunkt, dauerhafter Widerruf, Wiederholungsschutz und zentrale Abmeldung fehlen; keine Aktivierung.
- `JAUSI_IDENTITY_STRICT_SESSION_VALIDATION=true` prüft die signierte Session-ID bei jeder Anfrage. Ohne Live-Quelle verhindert der Schalter den App-Start; In Staging aus. Unbestätigte Sitzungen: 401.
- Adressänderungen verknüpfter Konten bleiben gesperrt. Adressersetzung erfordert Offline-Datenisolation. Vor Produktion muss ADR-0012 freigegeben sein: Das Schema reserviert Altadressen auch bei deaktivierter zentraler Anmeldung. Fehlende Kontolöschung blockiert den Cutover.
- Für weitere Studienprojekte denselben Dienst mit eigenem Client (exakte Redirects), eigener App-Datenbank und bei abweichenden Vertrauensgrenzen eigenem Realm verwenden. Kein gemeinsam genutztes Client-Secret.
- Vor der Freigabe Ressourcen messen, Sicherheitsupdates der gepinnten Images prüfen und beide Datenbanken unabhängig sichern und wiederherstellen.
