---
status: "vorgeschlagen"
datum: "2026-12-24"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0019: Freiwillige Profilvorlieben

**Kurzfassung:** Optionale Kochvorlieben soll später den Einstieg und Rezeptvorschläge vereinfachen. Die Vorbereitung bleibt deaktiviert. Allergie- und Gesundheitsdaten werden nicht erfasst.

## Kontext und Fragestellung

Nach dem MVP wünschen wir persönliche Vorlieben. Bestehende Konten und die Registrierung bleiben unverändert. Die Angaben dienen dem Kochen und sind keine medizinische oder ernährungsbezogene Beratung.

## Entscheidungskriterien

- Freiwillig, überspringbar und jederzeit löschbar.
- Keine Freitexte, Gesundheitsdaten, Diagnosen oder Rückschlüsse auf Allergien.
- Ausschließlich das eigene Konto darf die Angaben lesen und ändern.
- Kein Speichern im Browser, kein Protokollieren der Werte.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Nur lokale Vorlieben | Kein zusätzlicher Serverbestand | Auf jedem Gerät neu eingeben; Risiko geteilter Geräte |
| Eigene optionale Profiltabelle | Geräteübergreifend, getrennt von Anmeldung und Berechtigungen | Zusätzliche Datenhaltung und Datenschutzhinweise |
| Angaben im Identitätsdienst | Zentral | Fachliche Einstellungen und Identität vermischt |

## Entscheidung und Begründung

Vorgeschlagen wird die eigene Tabelle mit einem optionalen Datensatz je Konto. Eine neue Funktion ist standardmäßig ausgeschaltet. Erst nach fachlicher und datenschutzrechtlicher Freigabe (T25) kann eine Umgebung sie aktivieren.

Fest definierte Vorlieben: flexible, vegetarische oder vegane Küche, gewünschte Zubereitungszeit und übliche Portionsanzahl. Keine Angaben sind Pflicht. Das Speichern aller Werte als leer entfernt den Datensatz. Die Löschung des Kontos entfernt ihn ebenfalls.

Allergien und Unverträglichkeiten können Gesundheitsdaten offenbaren. Vor einem eigenen Konzept zu Rechtsgrundlage, Einwilligung, Datenminimierung, Sicherheit und Widerruf werden sie nicht erfasst. Rezeptinformationen garantieren nie die Eignung bei Allergien.

## Folgen

- Vorlieben ändern weder Kontoberechtigungen noch das bestehende Matching.
- Ein optionaler Einrichtungsdialog kann später dieselben Felder verwenden.
- Datenschutzhinweise und tatsächliche Verarbeitung vor Freigabe prüfen.

## Bestätigung

Geplant: API-Tests für Standardwerte, Ablehnung fremder und unzulässiger Daten, Löschung sowie deaktivierte Funktion. Browserprüfung auf beiden Sprachen und Abmelden während einer Anfrage.

## Erneute Prüfung und Referenzen

Vor Personalisierung von Vorschlägen, Speicherung weiterer Vorlieben oder Allergien neu bewerten. Siehe [MVP](../mvp.md) und [Datenmodell](../datenmodell.md).
