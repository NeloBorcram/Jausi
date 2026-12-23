---
status: "vorgeschlagen"
datum: "2026-12-22"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0009: Keycloak als zentraler Identity Provider

## Kontext und Fragestellung

Nach dem MVP soll die [Auth-Epic #320](https://github.com/NeloBorcram/Jausi/issues/320) verifizierte E-Mail-Konten, Passwort-Wiederherstellung und Google-Anmeldung ermöglichen. Die fachlichen Konten und deren Daten (US-23, US-24 und US-26) bleiben in Jausi. Die Entscheidung ändert den MVP-Umfang nicht.

## Entscheidungskriterien

- OIDC (OpenID Connect) mit Standardbibliotheken, keine selbst entwickelte Passwort-Reset-Logik.
- Keine automatische Verknüpfung bestehender Jausi-Konten allein anhand einer E-Mail-Adresse.
- Wiederverwendbare Identity-Infrastruktur, getrennt von fachlichen Daten und Geheimnissen.
- Bezahlbarer Betrieb auf dem bestehenden VPS, mit Upgrade bei Bedarf.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Keycloak mit PostgreSQL | Open Source, Standards, integrierte Kontoverwaltung und Identity Brokering | Zusätzlicher Dienst, Ressourcenbedarf, Backup und Sicherheitsupdates |
| Eigene Authentifizierung in Spring Security ausbauen | Weniger Infrastruktur | Passwort-Lebenszyklus, Verifikation und Provider-Integration selbst verantworten |
| Externer SaaS-IdP | Weniger Betriebsaufwand | Abhängigkeit, Kosten und Datenschutzprüfung |

## Entscheidung und Begründung

Manuel beauftragt eine direkte, zunächst opt-in Implementierung von Keycloak ohne separates PoC. Eine Teamentscheidung für den produktiven Wechsel steht aus ([T19](../team/teamfragen.md#offen)). Spring Security bleibt für die Autorisierung der API und für die serverseitigen Sitzungen verantwortlich. Keycloak übernimmt Registrierung, Anmeldung, E-Mail-Verifikation, Passwortänderung/-Reset und den Google-Broker. Jausi verwendet einen vertraulichen OIDC-Client mit Authorization Code Flow und PKCE; Browser erhalten keine API-Access-Tokens. Ein fachliches Konto identifiziert sich dauerhaft durch seine interne ID; eine externe Identität durch das Paar Issuer/Subject. Weitere Projekte sollen eigene Clients bzw. bei abweichenden Vertrauensgrenzen eigene Realms erhalten.

## Folgen

- Für Staging einen eigenen Compose-Stack am vorhandenen Staging-Edge-Netz verwenden. Caddy bleibt der einzige öffentliche Einstieg; Produktion erhält keine Identity-Konfiguration. Der Test startet ohne Google; die Jausi-App wird erst nach erfolgreicher OIDC-Prüfung umgeschaltet.

- Separate Datenbank und Sicherungen für Identitäten; kein Passwort-Hash-Export an Google.
- Bestehende Konten können eine verifizierte Identität aus einer gültigen alten Sitzung heraus verknüpfen; gleiche E-Mail allein reicht nicht.
- Normalbetrieb und Demo bleiben bis zur Freigabe auf der bestehenden Anmeldung. Keine automatische Produktivumschaltung.
- Rollen, Feature Flags, weitere Broker und produktiver Cutover bleiben Folgearbeiten der Epic. Feature Flags ersetzen keine serverseitigen Berechtigungen.
- Kontolöschung, E-Mail-Wechsel, globale Sitzungswiderrufe, Datenschutztexte und Offline-Isolation müssen vor dem Cutover gemeinsam abgenommen werden.


## Produktionsvorbereitung (Vorschlag)

Diese Prüfliste bereitet den Wechsel vor; sie ist keine Freigabe zur Installation oder Umschaltung. Die lokale Anmeldung bleibt bis zur Teamfreigabe aktiv.

- **Kapazität:** Auf dem VPS `free -h`, `df -h /` und `sudo docker stats --no-stream` ausführen. Für einen zweiten Identity-Stack zunächst mindestens 1,8 GiB verfügbaren RAM und 3 GiB freien Speicher als Startgrenze nachweisen. Laufende Datenbanken und zusätzliche Sicherungen bei der Speicherplanung berücksichtigen. Der bestehende VPS hat 4 GB RAM; eine Lastmessung ist Pflicht, bei Ressourcenmangel zuerst aufrüsten.
- **Trennung:** Eigene Compose-Instanz mit eigenem Realm, eigener Identity-Datenbank, Volume, Netzwerk, Admin- und Client-Secrets vorsehen. Keine Staging-Benutzer übernehmen. Nur Caddy ist öffentlich; Admin- und Master-Realm-Routen bleiben gesperrt.
- **DNS und TLS:** `auth.jausi.at` auf die VPS-Adresse prüfen; `auth-staging.jausi.at` bleibt unverändert. HTTPS und den Issuer `https://auth.jausi.at/realms/jausi` nach separater Freigabe prüfen. Die App verwendet ausschließlich `https://app.jausi.at/login/oauth2/code/keycloak` als produktive Callback-Adresse.
- **Zugangsdaten:** Eigener Brevo-SMTP-Key (Port 2525, STARTTLS) und eigener Google-OAuth-Client mit Callback `https://auth.jausi.at/realms/jausi/broker/google/endpoint`. Geheimnisse im Passwortmanager und in privaten root-Dateien auf dem VPS halten, nicht in Git oder Staging wiederverwenden.
- **Sicherung:** Fachliche und Identity-Datenbanken getrennt sichern, verschlüsselt außerhalb des VPS aufbewahren und gemeinsam konsistent in isolierter Umgebung zurücksichern. Rückweg ohne Verlust neu verknüpfter Konten nachweisen.
- **Cutover:** [Abnahmeliste](../team/identity.md#abnahme-vor-produktivbetrieb) und offene Grenzen abarbeiten. Kontolöschung, globale Sitzungswiderrufe, E-Mail-Wechsel und Migration müssen funktionieren. Erst nach Freigabe `SPRING_PROFILES_ACTIVE=identity` und die produktiven OIDC-Werte in `app.env` setzen. Feature Flags ändern keine Kontobindung und ersetzen keinen Rückweg.

Die vorbereiteten Produktionsdateien liegen unter `infra/identity/`. Nach Review eine eigene root-Datei `/opt/jausi-production-identity/.env` mit Modus 600 aus `production.env.example` erstellen. `bootstrap-production.sh --prepare-only` prüft getrennte Zugangsdaten und installiert ausschließlich Konfigurationsdateien. Es startet keine Container und ändert weder Caddy noch die App.

Für eine spätere Freigabe den getrennten Edge `jausi-production-edge` und den Identity-Stack bereitstellen. Die zusätzliche Caddy-Compose-Datei muss mit der bestehenden Staging-Proxy-Datei geladen werden. Caddy kann dafür eine Neuerstellung benötigen; ein eigenes Wartungsfenster und Rückrollverfahren vorab festlegen. Google bleibt beim Realm-Import entfernt und wird separat mit produktiven Zugangsdaten eingerichtet.

`sudo python3 infra/identity/check-production-proxy.py check-enable` prüft unter Release-Lock die installierten Dateien, Caddy und beide Compose-Modelle ohne Änderungen oder Geheimnisausgabe. `check-disable` prüft die Gegenrichtung. Kein Ersatz für die Abnahme.

Bei Freigabe muss `/opt/jausi-netcup/.env` dauerhaft `COMPOSE_FILE=compose.yml:compose.staging-proxy.yml:/opt/jausi-production-identity/compose.production-proxy.yml` enthalten. Vorher private Sicherung und atomare Änderung/Rückweg prüfen. Nur Caddy neu erstellen; beide App-Health-Checks, Staging-Zugangsschutz sowie Admin-/Master-Sperren prüfen. Registrierung (Realm-Vorlage erlaubt diese) und Google bis Cutover sperren. Staging-Bootstrap lehnt das zusätzliche Overlay derzeit sicher ab.

Ein JAR-Rollback setzt weder Identity-Daten noch Konfiguration zurück. Nach einer Kontomigration ist der alte lokale Passwort-Hash nicht mehr vorhanden. Abschalten der externen Anmeldung wäre dann kein sicherer Rückweg. Der manuelle Release-Workflow bleibt von der Identity-Umschaltung getrennt.

## Bestätigung

Geplante Prüfungen und offene Abnahmepunkte stehen in [Identity-Inbetriebnahme](../team/identity.md). Der Vorschlag ist erst nach Teamfreigabe und erfolgreichen Integrationsprüfungen produktivreif.

## Erneute Prüfung und Referenzen

Bei Lastproblemen, weiteren Projekten oder neuen Vertrauensgrenzen erneut prüfen. Ergänzt [ADR-0003](0003-technologie-stack.md), [ADR-0007](0007-login-sperre.md) und [ADR-0008](0008-netcup-hosting.md). [Keycloak Server Administration](https://www.keycloak.org/docs/latest/server_admin/), [Spring Security OAuth2 Login](https://docs.spring.io/spring-security/reference/servlet/oauth2/login/index.html).
