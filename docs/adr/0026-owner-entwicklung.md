---
status: "vorgeschlagen"
datum: "2026-12-26"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0026: Ausnahme für ein Owner-Konto während der Entwicklung

## Kontext und Fragestellung

Nach Google-Anmeldung fehlt der lokale OTP-Nachweis aus [ADR-0013](0013-privilegierte-identitaet.md). Der Betreiber möchte während der Einzelentwicklung die Verwaltung in beiden Umgebungen verwenden. Ein eingerichteter Faktor allein bestätigt keine frische Anmeldung.

## Entscheidungskriterien

Kontotrennung nach FR-16 und NFR-06, sofortiger Rollenentzug und ein einfacher Rückweg zur bisherigen Anforderung.

## Erwogene Optionen

| Option | Vorteil | Risiko |
| --- | --- | --- |
| Lokales OTP immer verlangen | Zusätzlicher Schutz bei gestohlener Sitzung | Google benötigt einen zusätzlichen Anmeldeablauf |
| Eine lokale Subject-ID je Umgebung zulassen | Keine Änderung der Google-Anmeldung | Eine übernommene Owner-Sitzung genügt für aktivierte Owner-Aktionen |

## Entscheidung und Begründung

Vorgeschlagen ist eine ausdrückliche Ausnahme je Umgebung über `JAUSI_ADMIN_OWNER_EXEMPT_SUBJECT`. Das Feld bleibt standardmäßig leer. Nur das gebundene Konto mit passendem Subject, gültiger Sitzung und OWNER im ID-Token und in Keycloak erhält ohne frische lokale MFA die Rolle OWNER. Weitere Rollen benötigen weiterhin MFA. Im Normalmodus bleiben erhöhte Rechte unterdrückt. Die Ausnahme betrifft auch aktivierte Schreibzugriffe dieses Owners und weicht insoweit von [ADR-0017](0017-private-verwaltungsaktionen.md) ab.

## Folgen

Kein globaler Wechsel im Realm. Der Verzicht gilt bei jeder Anmeldemethode dieses Kontos und endet nicht automatisch. Die vollständige Releaseprüfung akzeptiert einen eigenen, revisionsgebundenen Nachweis der Ausnahme anstelle des MFA-Nachweises. Beide gleichzeitig sind unzulässig. Die Risiken steigen insbesondere bei Freigabe von Schreibrechten.

## Bestätigung

`CurrentRolesTest` prüft die Kontobindung, fehlende Rollen und Ausfälle. Nach Auslieferung in jeder Umgebung neu anmelden und die Rollenanzeige, das Verzeichnis, das Audit und den Wechsel in die normale Ansicht prüfen. Ein zweites Konto ohne Rolle muss abgewiesen werden.

## Erneute Prüfung und Referenzen

Vor Aufnahme weiterer Benutzer oder Freischaltung von Schreibrechten die Ausnahme prüfen. Für die Rückkehr zur MFA die Variable aus der privaten `app.env` entfernen, den App-Container neu erstellen und den Entzug prüfen. Die Live-Prüfung nach [ADR-0016](0016-live-sitzungspruefung.md) bleibt aktiv.
