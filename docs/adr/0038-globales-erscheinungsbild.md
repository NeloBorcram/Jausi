---
status: "vorgeschlagen"
datum: "2026-12-27"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0038: Instanzweiter Designstandard

**Kurzfassung:** Owner und Admin können ein Design als Standard oder als erzwungene Darstellung festlegen. Persönliche Auswahlen bleiben erhalten.

## Kontext

[Story #618](https://github.com/NeloBorcram/Jausi/issues/618). Die bestehende Designauswahl ist lokal im Browser. Bei frühen UX-Versuchen und einer Neuinstallation soll ein zentraler Standard ohne Änderungen an einzelnen Konten möglich sein.

## Optionen

| Option | Bewertung |
| --- | --- |
| Festes Design im Frontend | Einfach, aber Änderung braucht Deployment |
| Überschreiben aller persönlichen Einstellungen | Unnötiger Datenverlust, nicht gut rückgängig zu machen |
| Versionierte Instanzeinstellung | Jederzeit änderbar, reversible Darstellung |

## Empfehlung

Eine einzelne Instanzeinstellung enthält ein validiertes Design, Modus und Revision. Der öffentliche Lesezugriff enthält keine Kontodaten. Änderungen sind nur nach serverseitiger Prüfung der Verwaltungsrollen möglich und werden protokolliert. Die Datenbanken für Staging und Produktion bleiben getrennt.

Im Standardmodus hat eine individuelle Auswahl Vorrang. Im erzwungenen Modus gilt die Instanzeinstellung; lokale Auswahlen werden weder gelöscht noch überschrieben. Ohne explizite lokale Auswahl gilt der App-Standard. Beim Zurückwechseln wird die vorherige Auswahl wieder wirksam. Nur vorhandene Designs sind erlaubt; frei eingegebene Stile sind ausgeschlossen.

## Bestätigung

Tests prüfen Rollen, erlaubte Werte, Revisionskonflikte, Protokollierung und das Zurückkehren zur individuellen Auswahl. Mobile Darstellung und Barrierefreiheit sind nach der Auslieferung zu prüfen.
