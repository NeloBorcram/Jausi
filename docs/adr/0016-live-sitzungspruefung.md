---
status: "vorgeschlagen"
datum: "2026-12-23"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0016: Private lesende Live-Sitzungsprüfung

Der vorgeschlagene Dienst prüft verknüpfte Jausi-Sitzungen beim Identity Provider. Er verwendet ein getrenntes Konto mit Leserechten und kann aktuelle Client-Rollen bestätigen. Der strikte Modus bleibt standardmäßig aus; die Teamfreigabe steht aus.

## Kontext und Fragestellung

Der Widerruf von Keycloak-Sitzungen soll alle verknüpften Jausi-Sitzungen erfassen (Issue #332). Privilegierte Rollen müssen zusätzlich bei Zugriff bestätigt werden (#330). Ein zuvor gültiger ID-Token allein weist keine aktuelle Sitzung nach.

## Entscheidungskriterien

- Keine positive Zwischenspeicherung des Sitzungsstatus; Fehler sperren den Zugriff.
- Kein Schreibrecht und keine öffentlichen Admin-Endpunkte.
- Signierte Identität, Sitzung und Zielclient exakt nachweisen.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Access-Token-Introspektion | Standardendpunkt ohne Admin-Rechte | Kurze Token-Laufzeit; Refresh-Verfahren nötig |
| Lesender privater Admin-Zugriff | Aktueller Benutzer und zugeordnete Client-Sitzung | Dienstkonto benötigt Leserechte auf Identitätsdaten |
| Nur Backchannel-Logout | Kein Abruf je Zugriff | Zustellung und dauerhafter Widerruf müssen gewährleistet sein |

## Entscheidung und Begründung

Vorgeschlagen ist der lesende Admin-Zugriff. Issuer, Subject und Sitzungs-ID stammen ausschließlich aus dem validierten ID-Token. Die private API bestätigt den aktivierten Benutzer und genau eine Sitzung mit der erwarteten Client-ID samt interner UUID. Beginn und letzte Aktivität müssen innerhalb der Realm-Grenzen liegen (8 Stunden und 30 Minuten). Auskunftsfehler werden abgewiesen.

Der Dienst spricht ausschließlich den zum konfigurierten Issuer passenden privaten Keycloak-Container im isolierten Docker-Netz an. Keine Weiterleitung, keine öffentlichen Admin-Routen, keine Fehlerausgabe mit Identitätsdaten. Die unverschlüsselte HTTP-Verbindung ist nur zwischen den identitätsbezogenen Containern innerhalb eines isolierten Host-Netzes zulässig. Keine Master-Realm- oder Administratorkonten für diesen Zugriff verwenden.

Die optionale Rollenquelle fragt zusätzlich effektive Rollen des Jausi-Clients ab. Sie akzeptiert nur bekannte Client-Rollen mit der passenden internen UUID. Die App prüft weiterhin aktuelle MFA und die Schnittmenge mit den signierten Rollen.

Ein interner Widerrufsspeicher bindet die Token-ID an Issuer, Client, Sitzung, optionales Subject und exaktes Ablaufdatum. Doppelte Zustellungen ändern nichts; widersprüchliche Zustellungen werden abgewiesen. Eine erfolgreiche Zustellung darf erst nach bestätigter Speicherung quittiert werden.

## Folgen

- Jede Anfrage benötigt aktuelle lesende Admin-Aufrufe. Last und Timeouts messen; kein Cache für Benutzer- oder Sitzungsstatus.
- Der Realm und die Client-Timeouts dürfen keine kürzeren Grenzen als geprüft erzwingen. Lokale App-Aktivität verlängert die Keycloak-Sitzung nicht.
- Keine Schreibrechte beim IdP oder globale Sitzungsverwaltung. Die Rollenquelle bleibt ohne eigenen Schalter deaktiviert.
- Der vorbereitete lokale Widerruf prüft Konto und aktuelle Sitzung vor dem Löschen anderer App-Sitzungen. Er zählt nur nach dem Löschversuch fehlende Datensätze. Ohne Endpunkt; konkurrierende Anfragen und Neuanlage bleiben vor Freigabe abzunehmen.
- Der standardmäßig deaktivierte Backchannel-Endpunkt akzeptiert nur signierte, kurzlebige Logout-Tokens mit Sitzungs-ID. Strikte Live-Sitzungsprüfung und Widerrufsspeicher sind Pflicht. Vor Aktivierung Aufbewahrung, Löschung und Wiederherstellung klären.
- Der Ablauf des Logout-Tokens beendet keinen gespeicherten Widerruf. Keine automatische Löschung bis zur sicheren Regelung der Sitzungslebensdauer.
- Der App-Start im strikten Modus bleibt ohne Live-Quelle gesperrt. Eine vorhandene Quelle muss in Staging abgenommen sein.

## Persönlicher App-Sitzungswiderruf

Der vorbereitete `POST /api/account/sessions/revoke-others` verlangt `jausi.sessions.revocation-enabled`, exaktes `jausi.deployment.environment=STAGING` und bestätigtes `jausi.deployment.protected-staging`. Für Produktion sind exaktes PRODUCTION, fehlender Staging-Schutz und zusätzlich `jausi.sessions.production-approved=true` erforderlich. Alle Voreinstellungen sperren die Funktion. Die Sitzungsübersicht meldet dieselbe Freigabe als Capability.

Nach ausdrücklicher Bestätigung werden höchstens 100 weitere, erneut kontogebundene App-Sitzungen geprüft und entfernt. Nur bestätigte Löschungen zählen; Unsicherheit liefert keinen Erfolg. Die aktuelle Sitzung bleibt bestehen; Google- und IdP-Sitzungen werden nicht beendet. Gleichzeitiges Speichern, fremde Konten und alte Cookies müssen vor Aktivierung mit PostgreSQL geprüft werden.

## Bestätigung

1. Einen separaten Dienstclient im Jausi-Realm mit minimalen Leserechten anlegen. Nur Benutzer, zugehörige Client-Sitzungen und bei Rollenprüfung Client-Rollenzuordnungen müssen lesbar sein. Den tatsächlichen Rechteumfang prüfen; Schreiboperationen und Master-Realm-Zugriff müssen scheitern.
2. App- und Keycloak-Container im jeweils getrennten privaten Edge-Netz verbinden. Von der öffentlichen Seite müssen Admin-Routen weiterhin 404 liefern.
3. Erst nach Freigabe den getrennten Dienstclient, sein Secret und die interne UUID des Jausi-Clients in der privaten App-Konfiguration hinterlegen:

   ```dotenv
   JAUSI_IDENTITY_LIVE_SESSION_SOURCE_ENABLED=true
   JAUSI_IDENTITY_LIVE_ROLE_SOURCE_ENABLED=false
   JAUSI_IDENTITY_STRICT_SESSION_VALIDATION=true
   JAUSI_IDENTITY_SESSION_CLIENT_ID=
   JAUSI_IDENTITY_SESSION_CLIENT_SECRET=
   JAUSI_IDENTITY_APPLICATION_CLIENT_UUID=
   ```

4. In Staging gültige Anmeldung, falsche Sitzungsbindung, Provider-Ausfall, abgelaufene Sitzung, Sperre des Benutzers und administrativen Sitzungswiderruf prüfen.
5. Rollenquelle separat in Staging einschalten. Entzug einer Rolle muss trotz unverändertem ID-Token sofort beim nächsten Zugriff wirksam sein. Schreibrechte und fehlende MFA weiterhin verweigern.
6. Vor dem Backchannel-Test die Staging-Proxy-Sperre installieren, öffentlichen 404 prüfen und Aufbewahrung freigeben. Erst dann in Staging `JAUSI_IDENTITY_BACKCHANNEL_LOGOUT_ENABLED=true` setzen. Mit `sudo --preserve-env=SSH_CONNECTION python3 infra/identity/prepare-staging-backchannel.py` private und öffentliche Negativproben ausführen. Nach Freigabe mit `--apply` ausschließlich die private Callback-Bindung und erforderliche Sitzungs-ID setzen; vorher erfolgt ein Identity-Backup.
7. Gültige Zustellung, Wiederholung, falsche Signatur, Datenbankausfall und Widerruf bei zwei Browsern prüfen. Lokaler Logout bleibt lokal. Kürzere Timeouts, Passwortwechsel, zentraler Logout und Kontolebenszyklus bleiben separat abzunehmen.

## Erneute Prüfung und Referenzen

Bei Wechsel des Identity Providers, der Realm-Grenzen oder der Leserechte erneut prüfen. Ergänzt [ADR-0009](0009-keycloak-identitaet.md) und [ADR-0013](0013-privilegierte-identitaet.md).

- [Keycloak Admin REST API](https://www.keycloak.org/docs-api/latest/rest-api/)
- [Keycloak Reverse Proxy](https://www.keycloak.org/server/reverseproxy)
