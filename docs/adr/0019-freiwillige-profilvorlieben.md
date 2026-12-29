---
status: "angenommen"
datum: "2026-12-24"
entscheidende: ["Manuel"]
einbezogen: []
informiert: []
---

# ADR-0019: Freiwillige Profilvorlieben

**Kurzfassung:** Optionale Kochvorlieben sollen den Einstieg und Rezeptvorschläge vereinfachen. Nur geschütztes Staging ist freigegeben; standardmäßig bleibt die Funktion aus. Allergie- und Gesundheitsdaten werden nicht erfasst.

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

Eine eigene Tabelle enthält einen optionalen Datensatz je Konto. Standardmäßig bleibt die Funktion aus. T25 erlaubt nur nichtmedizinische Vorlieben im geschützten Staging; die Produktivfreigabe bleibt separat. Keine Allergie- oder Gesundheitsdaten.

Fest definierte Vorlieben: flexible, vegetarische oder vegane Küche, gewünschter Zubereitungszeitbereich, übliche Portionsanzahl, Kocherfahrung, bevorzugter Kochaufwand, bevorzugte Küche, Budgetkategorie, Haushaltsgröße sowie optionale Auswahllisten zu Küchengeräten, Rezeptkategorien und geschmacklich nicht gemochten Zutaten. Es werden ausschließlich feste Auswahlcodes ohne Freitext, Begründung oder Gesundheitsbezug gespeichert. Keine Angaben sind Pflicht. Das Speichern aller Werte als leer entfernt den Datensatz. Ältere Clients dürfen neue Felder beim Speichern weglassen; diese werden dadurch nicht überschrieben. Leere Listen und explizites null setzen die betreffende Vorliebe zurück. Die Löschung des Kontos entfernt ihn ebenfalls. Ein bisheriger Einzelwert bleibt als gleiches Minimum und Maximum lesbar. Neue Clients speichern die beiden Grenzen; der bisherige Wert bleibt kompatibel als obere Grenze.

Allergien und Unverträglichkeiten können Gesundheitsdaten offenbaren. Vor einem eigenen Konzept zu Rechtsgrundlage, Einwilligung, Datenminimierung, Sicherheit und Widerruf werden sie nicht erfasst. Rezeptinformationen garantieren nie die Eignung bei Allergien. Auch die Auswahlliste für geschmacklich nicht gemochte Zutaten wird nicht zur Erkennung oder Ableitung von Allergien verwendet. Eine spätere Allergiefunktion benötigt eine separate freiwillige Einwilligungsoberfläche, Widerruf/Löschung, Zweckbindung, Zugriffskontroll- und Datensicherheitsprüfung sowie eine explizite fachliche Freigabe und unabhängige Tests. Bis dahin darf kein solcher Wert in API, Speicherung, Telemetrie oder Onboarding erscheinen.

## Folgen

- Vorlieben ändern weder Kontoberechtigungen noch das bestehende Matching.
- Der vorbereitete optionale [Einrichtungsdialog](0023-funktionsfreigabe.md) verwendet dieselben Felder. Überspringen speichert keine Vorlieben.
- Datenschutzhinweise, Aufbewahrung und tatsächliche Verarbeitung vor einer Produktivfreigabe prüfen (T25b).

## Bestätigung

Geplant: API-Tests für Standardwerte, Ablehnung fremder und unzulässiger Daten, Löschung sowie deaktivierte Funktion. Browserprüfung auf beiden Sprachen und Abmelden während einer Anfrage.

## Erneute Prüfung und Referenzen

Vor Personalisierung von Vorschlägen, Speicherung weiterer Vorlieben oder Allergien neu bewerten. Siehe [MVP](../mvp.md) und [Datenmodell](../datenmodell.md).
