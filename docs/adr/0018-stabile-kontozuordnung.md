---
status: "vorgeschlagen"
datum: "2026-12-24"
entscheidende: []
einbezogen: [Manuel]
informiert: []
---

# ADR-0018: Stabile Kontozuordnung bei Adresswechsel und zusätzlichen Anmeldemethoden

Eine Anmeldung mit anderer Methode oder geänderter E-Mail darf weder ein zweites fachliches Konto noch Zugriff auf fremde Offline-Daten erzeugen.

## Kontext und Fragestellung

Die lokale Web-App verwendet die E-Mail-Adresse als Besitzerkennung ihrer Offline-Kopie. Ein verknüpftes OIDC-Konto hat einen stabilen Issuer und Subject. AUTH-06, AUTH-10 und die produktive Migration benötigen eine gemeinsame Regel zur Kontozuordnung. Der MVP-Scope bleibt unverändert (US-23, US-24, US-30).

## Entscheidungskriterien

- Die fachliche Konto-ID und ihre Daten bleiben bei jeder Anmeldemethode erhalten.
- Keine automatische Verknüpfung allein aufgrund gleicher E-Mail-Adressen.
- Adresswechsel, Kontoentzug, Offline-Cache und ältere App-Versionen bleiben voneinander isoliert.
- Kein Benutzer darf seine letzte nutzbare Anmeldemethode entfernen.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| E-Mail als Kennung beibehalten und Adresswechsel sperren | Kleiner Umbau | Keine dauerhafte Unterstützung wechselnder Adressen |
| Stabile fachliche Konto-ID, Anmeldemethoden im IdP | Identität unabhängig von E-Mail und Anbieter | Additive API- und Cache-Änderung, Rollback-Nachweis nötig |
| Separate Jausi-Konten pro Provider später zusammenführen | Einfache erste Anmeldung | Dubletten, Datenkonflikte und Gefahr einer fremden Kontoübernahme |

## Entscheidung und Begründung

Vorschlag: Jausi verwendet weiterhin genau eine verknüpfte Identität aus dem eigenen Keycloak-Realm. Weitere Anmeldemethoden verwaltet Keycloak nach Nachweis beider Identitäten. Passwort und externer Broker bleiben gleichwertige Anmeldemethoden; alte Jausi-Passwörter werden nicht reaktiviert.

Die App erhält aus der authentifizierten Sitzung eine dauerhafte fachliche Konto-ID. Sie bindet neue Offline-Kopien an diese ID statt an die E-Mail. Die ID ist keine Berechtigung und wird serverseitig bestimmt. Sie ist niemals Eingabe für den Zugriff auf fachliche Daten.

## Vorbereiteter Sitzungsvertrag

Registrierung, Anmeldung, Sitzungsprüfung und Avatarantwort liefern zusätzlich `accountId` als Dezimalzeichenfolge. Alte Clients ignorieren das zusätzliche Feld; neue Clients behandeln fehlende IDs als unbekannt. Die ID stammt ausschließlich aus der bestätigten Sitzung. Sie gewährt keinen Zugriff und ist kein Anfrageparameter. Adresswechsel und Produktivaktivierung bleiben separat freizugeben.

## Versionierte Offline-Kopie

Neue Kopien und Tab-Metadaten verwenden getrennte `v2`-Schlüssel mit stabiler Konto-ID. Alte E-Mail-Kopien werden verworfen. Ein bestätigter ID-Wechsel leert die Kopie; dieselbe ID behält sie bei geänderter Adresse. Antworten einer früheren Sitzung werden beim Vorladen verworfen. Ohne bestätigte oder zuvor gespeicherte stabile ID bleibt Offline-Lesen gesperrt. Adresswechsel bleiben bis zur Altclient-Abnahme aus.

Rezeptformulare und einzelne Abschnitte behalten die ursprünglich bestätigte Konto-ID. Ihre Sitzungsprüfung übergibt die vollständige Serveridentität, damit die Offline-Kopie bei eigenen Änderungen erhalten bleibt. Eine andere oder fehlende ID sperrt den Schreibversuch auch bei gleicher Adresse; erneuter Fokus hebt diese Sperre nicht ohne passende ID auf. Altserver ohne IDs behalten ihren bisherigen Formularablauf, erzeugen aber keine neue Offline-Kopie.

## Folgen

- Zunächst den Sitzungsvertrag additiv erweitern und beide App-Versionen testen. Alte Cache-Einträge ohne stabile Besitzerkennung nicht übernehmen. Sie werden bei der nächsten erfolgreichen Online-Anmeldung neu geladen.
- Bei unbekannter Sitzung und fehlender stabiler Besitzerkennung keine Daten anzeigen. Eine bestätigte andere Konto-ID, Abmeldung oder Widerruf leert die lokale Kopie.
- Die neue verknüpfte Kontolöschung behält den stillgelegten E-Mail-Claim bis zur Aufbewahrungsentscheidung. So erhalten andere Identitäten keinen Zugriff über eine wiederverwendete Adresse.
- N-1-Clients benutzen weiterhin die E-Mail. Adresswechsel bleiben gesperrt, bis alte Clients und alte Offline-Kopien sicher behandelt sind. Reservierung und Aufbewahrung alter Adressen folgen [ADR-0012](0012-legacy-email-reservierung.md).
- Verknüpfung und Entfernung eines Providers erst nach frischem Identitätsnachweis. Der IdP muss letzte nutzbare Methode, Wiederherstellung und parallele Änderungen zuverlässig prüfen.
- Anbieterbezogene Tokens nicht speichern. Keine öffentliche Keycloak-Admin-API; kein zusätzliches Provider-Passwort in Jausi.
- Privilegierte Konten behalten ihre Mehrfaktor-Anforderung. Support kann kein Konto durch Übereinstimmung einer Adresse automatisch übernehmen oder die einzige Methode entfernen.

## Bestätigung

Geplant sind Tests mit zwei Browsern und synthetischen Konten:

| Fall | Erwartung |
| --- | --- |
| Zwei Anmeldemethoden, dieselbe Keycloak-Identität | Eine fachliche Konto-ID und dieselben Daten |
| Gleiche E-Mail, andere Identität ohne Eigentumsnachweis | Keine Verknüpfung und keine Datenübernahme |
| E-Mail-Wechsel nach Verifikation | Gleiche Konto-ID, kein Zugriff über alte oder fremde Cache-Kennung |
| Konto A meldet sich ab, Konto B meldet sich an | Keine Offline-Daten von A sichtbar |
| Alter Client oder Cache ohne ID | Kein Übertrag fremder Daten; sichere Neuladung |
| Letzte Methode entfernen oder parallele Entfernung | Abgelehnt; bestehendes Konto bleibt erreichbar |
| Widerruf und Rollback auf N-1 | Zugriff entsprechend Widerrufsregel; keine Datenverwechslung |

Die produktive Freigabe wartet auf diese Abnahme und die Teamentscheidung T24.

## Erneute Prüfung und Referenzen

Bei neuen Brokern, Änderung des Offline-Vertrags oder neuer Rollback-Grenze prüfen. Ergänzt [ADR-0005](0005-offline-lesen-und-matching-im-client.md), [ADR-0009](0009-keycloak-identitaet.md), [ADR-0011](0011-kompatibilitaet-und-schema-versionierung.md), [ADR-0012](0012-legacy-email-reservierung.md) und [ADR-0013](0013-privilegierte-identitaet.md).
