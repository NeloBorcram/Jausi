---
status: "vorgeschlagen"
datum: "2026-12-26"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0027: Laufzeitfreigaben für Nutzererlebnis

**Kurzfassung:** Eine kleine Liste optionaler Oberflächenpfade kann in freigegebenem geschütztem Staging administrativ gesteuert werden. Die Vorgabe ist aus. Die Entscheidung über Aktivierung und weitere Funktionen bleibt getrennt.

## Kontext und Fragestellung

[ADR-0023](0023-funktionsfreigabe.md) trennt Freigabe und Rechte. Manuel wünscht in #557 Wechsel zwischen Einstiegsvarianten ohne Neustart. Der optionale Assistent nutzt weiterhin [ADR-0019](0019-freiwillige-profilvorlieben.md).

## Entscheidungskriterien

- Nur aktuelle wirksame OWNER- oder ADMIN-Rollen dürfen bekannte Pfade ändern.
- Globale Sperre, Umgebungsgrenzen und einzelne Freigaben bleiben unabhängig.
- Keine Speicherung von Vorlieben oder Rollen in den Freigaben. Keine Produktionsaktivierung.

## Erwogene Optionen

| Option | Vorteile | Nachteile |
| --- | --- | --- |
| Startkonfiguration | Einfach | Neustart für Auswahl nötig |
| Feste Datenbankfreigaben | Nachvollziehbar und ohne Neustart | Neue Migration, Prüfungen und Bedienoberfläche |
| Beliebige Schlüssel | Flexibel | Unkontrollierte Berechtigungs- und Sichtbarkeitsrisiken |

## Empfehlung

Feste registrierte Pfade mit NONE, ALL und NEW. NEW bedeutet Kontoerstellung ab Zeitpunkt der Aktivierung. Alte Konten ohne bekannte Erstellungszeit zählen nicht dazu. Die Erstellungszeit stammt ausschließlich aus der Datenbank. Änderungen sind revisionsgebunden und werden mit Zeitpunkt und Konto-ID nachvollziehbar gespeichert.

Der erste Pfad ist der freiwillige Vorlieben-Assistent. Weitere Pfade erhalten eigene Prüfungen und Freigaben. Keine Änderung an Rollen, Operations oder persönlichen Schaltern.

## Folgen

Die Migration ist additiv. Bei abgeschalteter Grenze gibt es keine administrative Änderung. Fehlende Daten oder Ablehnung verbergen neue optionale Pfade. Kein Schalter ersetzt die Fachautorisierung oder die Datenschutzprüfung.

## Bestätigung

Geplant: Testmatrix der Grenzen, Rollenablehnung, konkurrierende Änderungen, unbekannte Kontoerstellung, Datenbankmigration und Staging-Geräteprüfung. Die vorbereitete Implementierung bleibt bis zur gesonderten Freigabe deaktiviert.

## Erneute Prüfung und Referenzen

Vor Produktionsfreigabe, automatisierter Personalisierung oder neuen Registrierungsdaten erneut prüfen. Siehe #557, ADR-0019 und ADR-0023.
