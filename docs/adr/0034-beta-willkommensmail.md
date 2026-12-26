---
status: "vorgeschlagen"
datum: "2026-12-26"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0034: Optionale Beta-Willkommensmail

## Kontext und Fragestellung

Bei der Aufnahme eines Kontos in die Beta-Zielgruppe wünscht Manuel eine freiwillige Benachrichtigung mit Jausi-Logo und App-Link. Die Mitgliedschaft ist weiterhin ein Produktmerkmal, keine Keycloak-Rolle ([ADR-0028](0028-gezielte-freigaben.md)).

## Entscheidungskriterien

- Nur neue Mitgliedschaft, explizite Auswahl und aktuell bestätigte E-Mail-Adresse.
- Kein Versand durch alte API-Clients, bei Entzug, Versionskonflikt oder gescheiterter Transaktion.
- Keine Zugangsdaten, Kontoinhalte, Tracking-Pixel oder externen Bilder in der Nachricht.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Bestehender Brevo-Relay mit eigenem App-Mailclient | Kein weiterer Dienst, getrennte Sendeentscheidung | Geschützte Relay-Konfiguration nötig |
| Keycloak-Aktionsmail | Bestehender Versandkanal | Falsche Semantik; nötige zusätzliche IdP-Berechtigungen |
| Neue Queue und Maildienst | Zuverlässige spätere Zustellung | Mehr Infrastruktur und sensible Verarbeitung |

## Entscheidung und Begründung

Vorschlag: Nach Commit der Mitgliedschaft optional direkt per bestehendem Brevo-Relay mit obligatorischem STARTTLS und geprüftem Host senden. Der private Lesedienst bestätigt die Adresse und den Kontostatus erneut. Der Mailclient benutzt den festen Absender noreply@jausi.at. Das eingebettete vorhandene Logo und der feste Link der Umgebung verwenden keine persönlichen Daten. Ein eigener Relay-Schlüssel ist langfristig vorzuziehen.

Der Versand ist begrenzt, höchstens zehn Empfänger pro Anfrage. Alte API-Clients versenden nichts; die Oberfläche wählt bei Aufnahme die Option standardmäßig aus. Ausfall und unbekannte Zustellung ändern die Mitgliedschaft nicht. Kein automatischer Wiederholungsversuch.

## Folgen

Der Host darf vorhandene, gültige und private Relay-Konfiguration derselben Umgebung übernehmen. Andere Zugangsdaten bleiben getrennt. Bei abweichendem oder fehlendem Absender wird die Mail-Funktion nicht aktiviert. Keine Aussage über Zustellung ohne Live-Test.

## Bestätigung

Tests für Berechtigung, Revision, Commit-Reihenfolge, Empfängerprüfung, MIME-Nachricht, eingebettetes Logo, Absender, Fehlschläge und sichere Host-Konfiguration. Echte Abnahme mit freiwilligem Testkonto in Staging, anschließend separate Produktionsfreigabe.

## Erneute Prüfung und Referenzen

Vor externer Nutzereinführung, automatischen Wiederholungen oder weiteren Mail-Arten. Siehe T31 in [teamfragen.md](../team/teamfragen.md#offen).
