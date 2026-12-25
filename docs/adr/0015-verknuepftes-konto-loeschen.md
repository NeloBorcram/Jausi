---
status: "vorgeschlagen"
datum: "2026-12-23"
entscheidende: []
einbezogen: [Manuel]
informiert: []
---

# ADR-0015: Verknüpftes Konto sicher löschen

Jausi und Keycloak speichern unterschiedliche Teile eines Kontos. Ein Löschauftrag muss beide Systeme erfassen, auch bei Ausfällen. Die Freigabe und Anpassung der bisherigen Passwortbestätigung erfolgen über [T22](../team/teamfragen.md#offen).

## Kontext und Fragestellung

US-26 und FR-16 verlangen die Kontolöschung. T12 verlangt dafür das bisherige Passwort. Ein Google-Konto hat kein lokales Jausi-Passwort. Login oder gleiche E-Mail allein belegen keinen aktuellen Löschwunsch.

## Entscheidungskriterien

- Frische, kontogebundene Authentifizierung und ausdrückliche Bestätigung; Kundendaten anderer Konten bleiben unberührt (NFR-06).
- Keine Wiederanlage durch alte OIDC-Callbacks oder Sitzungen, keine Erfolgsmeldung bei Teilfehlern.
- Wiederholbarer Löschauftrag ohne gemeinsame Transaktion über zwei Datenbanken.
- Datenminimierung, kompatible Releases und kontrollierbare Wiederherstellung.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Nur Fachdaten löschen | Einfach, lokaler Ablauf | Keycloak bleibt aktiv; erneute Anmeldung kann Konto neu anlegen |
| Nur Keycloak-Löschung (auch Kontoverwaltung) | IdP-eigene Bestätigung, kein Schreibzugang zur Admin-API | Fachdaten bleiben, kein verlässliches gemeinsames Löschergebnis |
| Koordinierter, persistenter Löschauftrag | Fehler und Wiederholung beherrschbar; beide Datenbestände einbezogen | Zusätzlicher Zustand, Abnahme des IdP-Zugangs und Rückwegs erforderlich |

## Entscheidung und Begründung

Vorschlag: Nach expliziter Bestätigung und frischer OIDC-Neuauthentifizierung wird die genaue Konto-ID mit Issuer und Subject erneut serverseitig geprüft. Kennwortbestätigung nach T12 bleibt für lokale Konten unverändert.

Der Löschauftrag sperrt das verknüpfte Konto dauerhaft für Anmeldungen und fachliche Zugriffe, bevor eine externe Aktion erfolgt. Die Sperre und deren Zeitpunkt werden in einer lokalen Transaktion gespeichert. Ein separater, eng berechtigter IdP-Dienst entfernt ausschließlich das gebundene Konto und bestätigt dessen Abwesenheit. Verbindungsfehler, unklare Antworten und fehlende Berechtigung lassen den Auftrag offen.

Erst nach bestätigter Abwesenheit werden die Fachdaten in einer Transaktion gelöscht. Ein zusätzlicher technischer Wiederanlageschutz muss veraltete Callbacks abweisen. Seine Aufbewahrung wird nicht ohne Teamentscheidung festgelegt. Eine Statusabfrage und eine sichere Wiederholung dürfen keine fremden Konten offenlegen.

## Folgen

- Keine direkte Browser-Admin-API; kein Zugriff auf Google-Konten oder deren Passwort. Nur die Jausi-Identität im eigenen Realm löschen.
- Löschauftrag und Wiederanlageschutz müssen auch bei N−1 und beim Restore wirken. Bis zu deren Abnahme kein Cutover.
- Relevante Offline-Daten, E-Mail-Reservierungen, Audit und Sicherungen berücksichtigen. Pseudonyme Kennungen benötigen ebenfalls eine Aufbewahrungsregel.
- Die Teamfreigabe umfasst Datenminimierung, Fehlerüberwachung und Wiederanlauf. Das bestehende Passwort-API bleibt vorerst unverändert.

## Vorbereitete Laufzeit

Die additive Löschschnittstelle verlangt einen einmaligen Sitzungsauftrag und eine neue, passende OIDC-Anmeldung. Derselbe bereits frische Token genügt nicht. Rollen außerhalb USER sperren den Selbstlöschpfad. Separate Lösch- und Lesedienstclients bleiben nötig; keine pauschalen Admin-Zugangsdaten.

Ein bestätigter Auftrag wird vor dem IdP-Aufruf dauerhaft gespeichert und sperrt App-Sitzungen. Erst bestätigte Abwesenheit erlaubt die lokale Löschung. Unklare Ausgänge bleiben PENDING. Ein Datenbank-Guard verhindert Wiederanlage durch alte Callbacks; gemeinsame Sperren koordinieren Verwaltungsaufträge. Der bisherige E-Mail-Claim wird vor lokaler Löschung stillgelegt und bleibt erhalten. Damit können andere Identitäten und N−1-Registrierungen die Adresse nicht für fremde Offline-Kopien wiederverwenden. Pseudonyme Guard- und Ereignisdaten bleiben ohne automatische Bereinigung bis zur Aufbewahrungsentscheidung erhalten.

`jausi.identity.deletion.enabled`, `approved` und `retention-approved` bleiben aus. Produktion benötigt zusätzlich `production-approved` und die bestätigte Produktionsgrenze. Der zusätzliche Gate `jausi.identity.deletion.recovery-approved` erlaubt OWNER mit frischer MFA die ausdrückliche Wiederholung genau einer gespeicherten Auftrags-UUID. Ein RETRY-Ereignis wird vorher dauerhaft gespeichert. Die Diagnose zeigt offene Aufträge und begrenzte Ereignisse; keine Subjects oder Zugangsdaten. Keine automatische Wiederholung oder Freigabe. Diese Vorbereitung ersetzt keine Freigabe und keine Staging-Abnahme.

## Bestätigung

Geplant: frische Authentifizierung, fremde ID, Doppelklick, Timeout, Absturz zwischen Schritten, verlorene IdP-Antwort, Datenbankfehler, alte Sitzungen und Callbacks. Beide Datenbanken und den Wiederanlauf in Staging prüfen; keine echten Nutzerdaten für den Test.

## Erneute Prüfung und Referenzen

Bei weiteren Realms oder Diensten die Datenverantwortung erneut prüfen. Ergänzt [ADR-0009](0009-keycloak-identitaet.md), [ADR-0011](0011-kompatibilitaet-und-schema-versionierung.md), [ADR-0012](0012-legacy-email-reservierung.md) und [ADR-0014](0014-admin-audit.md). [Keycloak-Administration](https://www.keycloak.org/docs/latest/server_admin/#deleting-a-user).
