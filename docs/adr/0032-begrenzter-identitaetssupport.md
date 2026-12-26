---
status: "vorgeschlagen"
datum: "2026-12-26"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0032: Begrenzter privater Identitätssupport

Der Vorschlag konkretisiert [ADR-0017](0017-private-verwaltungsaktionen.md) für beide gehosteten Umgebungen. Keycloak bietet keinen einzelnen Admin-Bereich für Sperren und Sitzungswiderruf ohne Kontolöschung.

## Kriterien und Alternativen

| Option | Bewertung |
| --- | --- |
| Pauschale Admin-Rolle im App-Client | Unzulässiger Rechteumfang, auch Kennwortwechsel und Löschung |
| Privater, zweckgebundener Support-Dienst | Beschränkt die App-Schnittstelle; zusätzlicher kleiner Prozess je Umgebung |
| Ausschließlich private manuelle Änderungen | Keine Rollenverwaltung aus der Oberfläche, da Sitzungswiderruf fehlt |

## Empfehlung

Die Rollenverwaltung verwendet feingranulare Keycloak-Admin-Rechte (V2). Der Dienstclient erhält nur die Zuordnung der vier erhöhten Jausi-Rollen, keine Realm-Rollen oder Rechte für andere Clients.

Der Support-Dienst erhält die für Sperren und Sitzungswiderruf nötigen User-Rechte. Das Keycloak-Geheimnis verbleibt ausschließlich in seiner geschützten Umgebung. Jausi erhält ein separates Schnittstellengeheimnis. Die private Schnittstelle akzeptiert ausschließlich feste Sperr-, Entsperr- und Logout-Pfade für menschliche Konten sowie passende Nutzlasten. Kein Token-Endpunkt, keine Kennwortänderung, kein Löschpfad und keine Weiterleitung fremder Anfragen.

## Befristete Delegation für v0

Eine ausdrückliche Laufzeitoption (`JAUSI_ADMIN_DELEGATED_V0_ENABLED`, standardmäßig aus) ermöglicht zugewiesenen ADMIN-, MODERATOR- und DEV-Rollen die gemäß Rollenmatrix zulässigen Lese- und Funktionsverwaltungsrechte ohne frischen lokalen OTP-Nachweis. Sie verlangt eine gebundene, verifizierte Identität, strikte Live-Sitzungsprüfung sowie übereinstimmende Rollen im signierten ID-Token und in Keycloak. OWNER bleibt auf den bestehenden Einzelfall beschränkt. Sperren, Entsperren und Rollenänderungen verlangen weiterhin frische MFA oder die bestehende Owner-Ausnahme.

Eine entwendete delegierte Sitzung reicht für die freigegebenen Verwaltungsrechte aus. Vor Version 1 muss die Option abgeschaltet und der lokale MFA-Anmeldeweg mit dem Team abgenommen werden. Der Entzug aller delegierten Rechte ohne MFA ist mit abgeschalteter Option nachzuweisen. Die vorgeschlagene Ausnahme ersetzt nicht die Teamfreigabe.

## Folgen und Prüfung

Die App-Regeln für Zielbindung, letzten Owner, Audit und offene Aufträge bleiben unverändert. Separate Container, Netze, Clients und Geheimnisse verhindern eine Vermischung von Staging und Produktion. Ein kompromittierter Support-Prozess bleibt ein erhöhtes Risiko, da ihm Keycloak die umfassendere User-Verwaltung gewährt.

Vor Aktivierung werden getrennte Anmeldedaten, Rollen-Zuordnung und verweigerte Fremdrollen an einem temporären Testkonto geprüft. Die Support-Schnittstelle wird ohne echte Kontodaten getestet. Ein Fehler lässt das Setup nachvollziehbar stoppen. Die Teamfreigabe dieses Vorschlags und die tatsächliche Abnahme sind getrennt zu dokumentieren.

Quelle: [Keycloak Admin Permissions V2](https://www.keycloak.org/docs/latest/server_admin/#_fine_grained_permissions).
