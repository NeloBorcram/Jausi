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

## Bestätigung

Geplante Prüfungen und offene Abnahmepunkte stehen in [Identity-Inbetriebnahme](../team/identity.md). Der Vorschlag ist erst nach Teamfreigabe und erfolgreichen Integrationsprüfungen produktivreif.

## Erneute Prüfung und Referenzen

Bei Lastproblemen, weiteren Projekten oder neuen Vertrauensgrenzen erneut prüfen. Ergänzt [ADR-0003](0003-technologie-stack.md), [ADR-0007](0007-login-sperre.md) und [ADR-0008](0008-netcup-hosting.md). [Keycloak Server Administration](https://www.keycloak.org/docs/latest/server_admin/), [Spring Security OAuth2 Login](https://docs.spring.io/spring-security/reference/servlet/oauth2/login/index.html).
