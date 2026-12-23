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

Keine Installations- oder Umschaltfreigabe. Die lokale Anmeldung bleibt aktiv.

- **Kapazität:** Mindestens 1,8 GiB verfügbarer RAM und 3 GiB freier Speicher vor Start des zweiten Identity-Stacks. Lastmessung ist Pflicht; bei Ressourcenmangel zuerst aufrüsten.
- **Trennung:** Eigener Compose-Stack, Realm, Identity-Datenbank, Volume, Netzwerk, Admin- und Client-Secrets. Keine Staging-Benutzer übernehmen. Admin- und Master-Realm bleiben privat.
- **DNS/TLS:** `auth.jausi.at` auf VPS-Adresse; Issuer `https://auth.jausi.at/realms/jausi`; App-Callback ausschließlich `https://app.jausi.at/login/oauth2/code/keycloak`.
- **Secrets:** Eigener Brevo-SMTP-Key (Port 2525, STARTTLS) und Google-OAuth-Client (Callback `https://auth.jausi.at/realms/jausi/broker/google/endpoint`). Niemals in Git oder Staging wiederverwenden.
- **Sicherung:** Datenbanken separat sichern, verschlüsselt extern aufbewahren und gemeinsam konsistent isoliert zurücksichern. Rückweg ohne Verlust verknüpfter Konten nachweisen.
- **Cutover:** [Abnahmeliste](../team/identity.md#abnahme-vor-produktivbetrieb) und offene Grenzen abarbeiten. Nach Freigabe `SPRING_PROFILES_ACTIVE=identity` und produktive OIDC-Werte in `app.env` setzen.

Nach Review eine root-Datei `/opt/jausi-production-identity/.env` (600) aus `production.env.example` erstellen. `bootstrap-production.sh --prepare-only` installiert nur geprüfte Konfigurationsdateien; keine Containeränderungen. Separaten Edge `jausi-production-edge` und Stack nach Freigabe bereitstellen. Google bleibt beim Realm-Import entfernt und wird separat deaktiviert vorbereitet.

`sudo python3 infra/identity/check-production-proxy.py check-enable` prüft unter Release-Lock die installierten Dateien, Caddy und beide Compose-Modelle ohne Änderungen oder Geheimnisausgabe. `check-disable` prüft die Gegenrichtung. Kein Ersatz für die Abnahme.

## Getrenntes Proxy-Wartungsfenster (vor App-Cutover)

Nach Teamfreigabe, getesteten Sicherungen und Lastmessung die private Admin-CLI im Produktions-Keycloak authentifizieren. Registrierung dort abschalten; Google deaktiviert lassen. Den App-OIDC-Client, Redirect, PKCE und Google-Konfiguration prüfen. Keine Admin-Änderung außerhalb des Release-Locks.

```bash
sudo python3 infra/identity/check-production-proxy.py check-enable
sudo python3 infra/identity/transition-production-proxy.py enable --approved-proxy-window
```

Der zweite Befehl verlangt unveränderte Legacy-App-Konfiguration und eine interaktive Bestätigung. Er prüft Caddy-Routen exakt, sichert die private Compose-Auswahl und ändert ausschließlich Caddy unter beiden Deployment-Locks. Bei Fehlern stellt er die vorherige Auswahl wieder her. Den ausgegebenen Sicherungspfad bei Unterbrechung für die manuelle Rückkehr bereithalten. Kein Wiederherstellen ohne Abnahme.

Extern TLS, Issuer, Staging-Zugangsschutz sowie Admin-/Master-Sperren prüfen. Google-Callbacks zunächst nur in Staging testen. Den Rückweg mit `disable --approved-proxy-window` bei gesunder Legacy-App und unverändert geschlossenem Realm testen. Danach CLI-Kontext löschen. Staging-Bootstrap kann das zusätzliche Overlay ablehnen.

Vor dem späteren App-Cutover die App nur mit dem jeweiligen Identity-Edge verbinden, nie mit der Identity-Datenbank. Separate minimal berechtigte Service-Konten für Sitzungsabfragen und Lifecycle-Aktionen anlegen. Den Live-Sitzungswiderruf in Staging beweisen; Registrierung und Google erst mit geprüfter Kontoverknüpfung freigeben.

Ein JAR-Rollback setzt weder Identity-Daten noch Konfiguration zurück. Nach einer Kontomigration ist der alte lokale Passwort-Hash nicht mehr vorhanden. Abschalten der externen Anmeldung wäre dann kein sicherer Rückweg. Der manuelle Release-Workflow bleibt von der Identity-Umschaltung getrennt.

## Bestätigung

Geplante Prüfungen und offene Abnahmepunkte stehen in [Identity-Inbetriebnahme](../team/identity.md). Der Vorschlag ist erst nach Teamfreigabe und erfolgreichen Integrationsprüfungen produktivreif.

## Erneute Prüfung und Referenzen

Bei Lastproblemen, weiteren Projekten oder neuen Vertrauensgrenzen erneut prüfen. Ergänzt [ADR-0003](0003-technologie-stack.md), [ADR-0007](0007-login-sperre.md) und [ADR-0008](0008-netcup-hosting.md). [Keycloak Server Administration](https://www.keycloak.org/docs/latest/server_admin/), [Spring Security OAuth2 Login](https://docs.spring.io/spring-security/reference/servlet/oauth2/login/index.html).
