---
status: "angenommen"
datum: "2026-12-23"
entscheidende: ["Manuel"]
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0017: Private Verwaltungsaktionen und Rollenvergabe

Serverseitige Support-Aktionen und Rollenänderungen nutzen getrennte, eng berechtigte Dienstclients. Das Design ist für Staging angenommen. Die Aktivierung bleibt bis zur Abnahme und geklärten Aufbewahrung gesperrt.

## Kontext und Fragestellung

Die Verwaltung soll Konten suchen, sperren, entsperren und Verifikations- oder Reset-Mails anstoßen (#372). Owner sollen Rollen am Jausi-Client vergeben und entziehen (#373). FR-16 und NFR-06 verlangen Kontotrennung; Verwaltungsmetadaten sind eine ausdrücklich freizugebende Ausnahme, keine Einsicht in Fachinhalte. Kontolöschung folgt separat [ADR-0015](0015-verknuepftes-konto-loeschen.md).

## Entscheidungskriterien

- Minimale Rechte und Daten; keine öffentlichen Admin-Endpunkte des Identity Providers.
- Aktuelle Rollen und frische Mehrfaktor-Anmeldung nach [ADR-0013](0013-privilegierte-identitaet.md).
- Wirksamer Sitzungswiderruf, Erhalt mindestens eines handlungsfähigen Owners und nachvollziehbare Teilfehler.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Wartungszugang über privaten Keycloak-Tunnel | Kein App-Dienst mit Schreibrechten | Manueller Ablauf, zu breite Rechte, erschwerte fachliche Protokollierung |
| Jausi mit getrennten eng berechtigten Dienstclients | Einheitliche Autorisierung und gezielte Support-Funktionen | Getrennter Zustand in beiden Datenbanken, zusätzliche Betriebsprüfung |
| Eigene lokale Rollen- und Sperrtabellen als Autorität | Lokale Transaktionen | Widersprüche zum Identity Provider, doppelte Sicherheitslogik |

## Entscheidung und Begründung

Vorgesehen sind getrennte Schreib-Dienstclients für Kontosupport und Rollen am Jausi-Client. Der lesende Dienst nach [ADR-0016](0016-live-sitzungspruefung.md) bleibt unverändert. Nur der private Keycloak-Zugang der jeweiligen Umgebung ist erlaubt. Die tatsächlichen fein abgestuften Rechte müssen vor Freigabe nachgewiesen sein. Keine pauschalen Realm-Admin-Rechte, keine Master-Realm-Zugriffe, keine Passwortvergabe, Löschung oder Änderungen anderer Clients. Tokenquellen beziehen getrennte zweckgebundene Diensttokens über den privaten Realm-Endpunkt, ohne Cache oder Wiederholung. Schreibtransporte erlauben nur feste Pfade, Methoden und minimale Nutzlasten; keine Redirects. Laufzeitpfade bleiben standardmäßig deaktiviert.

Owner und Admin erhalten Support-Aktionen; nur Owner dürfen bekannte Jausi-Client-Rollen verändern. Admin bearbeitet nur Konten ohne erhöhte Rollen. Moderator und DEV erhalten dafür zunächst keine Rechte. Die Rollenmatrix gilt für die Staging-Implementierung. Eigene Rechte lassen sich über die Verwaltung nicht ändern. Die vorbereitete Policy schließt auch eigene Support-Aktionen aus. Der Server bindet Zielkonten an die interne Konto-ID und die gespeicherte Identität. Die Suche liefert nur notwendige Kontaktdaten, Status und für den Zweck erlaubte Rollen; niemals Fachinhalte.

Sperren und Rollenentzug müssen alle betroffenen Sitzungen widerrufen. Neue Rechte setzen eine frische Anmeldung voraus. Vor jeder Änderung muss die letzte handlungsfähige Owner-Identität geschützt sein. Änderungen, die diese Invariante betreffen, werden je Realm serialisiert und bei unklarem Zustand gesperrt. Direkte Notfalländerungen dürfen nicht gleichzeitig stattfinden.

## Folgen

- Externe Aufrufe können nicht atomar mit dem lokalen Audit erfolgen. Daher wird [ADR-0014](0014-admin-audit.md) für diese Aufrufe um einen dauerhaft gespeicherten Auftrag und korrelierte Absichts- und Ergebnisereignisse ergänzt.
- Vor externen Änderungen müssen Auftrag und Absicht gespeichert sein. Die Policy prüft aktuelle Rollen und Zielbindung vor und nach Reservierung. Bei unklarer Antwort, fehlendem Sitzungswiderruf oder verlorenem Ergebnisaudit bleibt der Auftrag offen. Erst bestätigter Zielzustand und gespeichertes Ergebnis erlauben Erfolg.
- Der vorbereitete Auftragsspeicher reserviert je App-Datenbank einen offenen Auftrag. Unveränderliche Absicht und Abschluss sind über dieselbe UUID korreliert. Ein unklarer Ausgang hält auch weitere Aufträge gesperrt. Der Adapter bestätigt einen belegten Platz nur ohne bereits verwendete Auftrags-ID. Abschlüsse vergleichen alle Felder der offenen Absicht. Die vorbereitete interne Diagnose liest den offenen Auftrag als unveränderliche Momentaufnahme ohne Identitätsbindung. Inkonsistenzen oder Lesefehler ergeben keinen leeren Platz. Ein Lesezugriff löst weder Wiederholung noch Abschluss oder Freigabe aus.
- Die strikte Sitzungsprüfung verweigert betroffenen Konten Zugriff bei offenen Sperren, Entsperrungen und Rollenänderungen. Ein nicht erreichbarer Auftragsspeicher führt ebenfalls zur Ablehnung. Wiederholung prüft Rollen und Zielzustand erneut; keine automatischen Mehrfach-Mails.
- Der vorbereitete Mutationsadapter prüft die gebundene Zielidentität und den exakten Zielzustand nach der Änderung. Sperren und Rollenänderungen verlangen zusätzlich bestätigten Sitzungswiderruf. Mailbestätigungen ohne Zustellnachweis lassen den Auftrag offen.
- Die vorbereitete lesende Zielprüfung bindet die Konto-ID an Issuer und Subject. Sie prüft verifizierte Kontaktdaten, Client-Rollen und Online- sowie Offline-Sitzungen. Die Bindung wird anschließend erneut gelesen. Der Rollen-Schreibpfad benötigt eigene Aktivierung und getrennte Geheimnisse. Die autorisierende Beobachtung begrenzt Akteursrollen auf frische Sitzungs- und IdP-Rechte. Ein anderer bestätigter aktiver Owner bleibt erhalten.
- Aufträge und Audit enthalten nur technische Kennungen, interne Konto-IDs, Aktion, Zeit und Ergebnis. Keine Mailtexte, Zugangsdaten, Tokens oder Fachinhalte.
- Der Befehl erzeugt Akteur und Auftrags-ID serverseitig. Unbestätigbare Mail-Aufträge bleiben gesperrt.
- API und Auftrags-/Auditschema folgen dem Design; Aufbewahrung und Aktivierung bleiben offen ([T23](../team/teamfragen.md#offen)); der Notfallzugang bleibt getrennt.

## Vorbereiteter Statusendpunkt

`POST /api/admin/users/{targetId}/status` bietet ausschließlich Sperren und Entsperren. Der [Laufzeitaufbau](../../backend/src/main/java/at/jausi/account/StagingAdminActionsConfiguration.java) verlangt bestätigte Staging-Grenzen, strikte Live-Prüfung, getrennte Geheimnisse und ausdrückliche Aktions- und Aufbewahrungsfreigaben. Es gibt keinen Rollen-Schreibclient im Statuspfad. Die Oberfläche entdeckt Aktionen über denselben Server-Gate.

Entsperren setzt nachweislich fehlende Online- und Offline-Sitzungen voraus. COMPLETE, BUSY und CONFIRMED_FAILURE sind bestätigte Domänenergebnisse; PENDING bleibt unklar und sperrt Wiederholung. Fehler sind kein Nachweis ausgebliebener Wirkung. Ein ausgeschalteter Gate hebt bereits gespeicherte Aufträge nicht auf; Abgleich bleibt privat.

`POST /api/admin/users/{targetId}/roles` benötigt zusätzliche Rollen-, Aktivierungs- und Aufbewahrungsfreigaben. Der Statuspfad erhält keinen Rollen-Schreibclient. Die Oberfläche verlangt ausdrückliche Bestätigung; Selbständerungen und USER bleiben gesperrt.

Die optionale OWNER-Diagnose `/api/admin/operations` liest offene Verwaltungsaufträge und höchstens 100 Löschereignisse ohne Identitätsbindung. Der Lesezugriff wird vor Ausgabe auditiert; Fehler liefern keine Teilansicht. Sie gibt keinen Verwaltungsauftrag frei. Nur der getrennt freigegebene Löschwiederanlauf darf einen gespeicherten Löschauftrag erneut prüfen. Keine automatische Wiederholung.

## Vorbereitete Produktionsgrenze

Private Clients verwenden feste Umgebungsziele. Alte Konstruktoren bleiben auf Staging begrenzt. Produktion verlangt `jausi.admin.actions.production-approved=true`, PRODUCTION und fehlenden Staging-Schutz. Andere Freigaben bleiben erforderlich; keine automatische Aktivierung.

## Bestätigung

Geplant: erlaubte und verbotene Rollen, fehlende MFA, Selbstbeförderung, gleichzeitiger Entzug der letzten Owner-Rollen, falsche Zielidentität und fehlender Zugriff auf fremde Fachinhalte. Rechte der Dienstclients mit negativen Tests prüfen. Ausfall vor und nach externen Änderungen, Wiederholung, Auditfehler und Widerruf in mehreren Sitzungen nachweisen. Separate Testkonten verwenden; kein produktiver Betrieb ohne Abnahme.

## Erneute Prüfung und Referenzen

Bei Änderung der Rollengrenzen, IdP-Rechte oder Aufbewahrung erneut prüfen. Ergänzt #368, #372 und #373.
