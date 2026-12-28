---
status: "vorgeschlagen"
datum: "2026-12-28"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0041: Externe Rezeptintegration

**Kurzfassung:** Ein versionierter Rezeptimport verbindet persönliche Archive mit beliebigen externen Assistenten. Die Erweiterung liegt außerhalb des Kurs-MVP und bleibt bis zur Freigabe deaktiviert.

## Kontext und Fragestellung

Manuel beauftragte die Implementierung einer optionalen Integration (AF-2, US-04, US-13, US-30, NFR-06). Sie baut auf [ADR-0022](0022-redaktionelle-kataloge.md) und [ADR-0037](0037-private-beispielrezeptkopien.md) auf. Der Kurs-MVP bleibt unverändert. Die App ruft weder fremde Webseiten noch einen AI-Anbieter auf.

## Entscheidungskriterien

- Vorhandene Rezeptvalidierung, Kontotrennung, Zutaten-IDs und CSRF-Schutz bleiben erhalten.
- Unbekannte oder mehrdeutige Zuordnungen sind sichtbar, nie automatische Katalogänderungen.
- Persönlicher Import und redaktionelles Publizieren haben getrennte Rechte.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| JSON-Import und enge API | Anbieterunabhängig, überprüfbar, keine Modellkosten | Benutzer muss Zuordnungen prüfen |
| Direkte AI-Integration | Bequeme Eingabe | Modellkosten, Datenschutz, zusätzliche Anbieterabhängigkeit |
| Keycloak-Zugriffstoken | Standardisierte Delegation | Neue Client-Konfiguration und Freigabe erforderlich |

## Entscheidung und Begründung

Empfohlen sind JSON-Schema, Vorschau und expliziter Import. Ein separater, zustandsloser API-Pfad akzeptiert nur befristete, widerrufbare, gehashte Berechtigungsnachweise. Sie sind an die ausstellende Anmeldung gebunden und verleihen keine allgemeinen Rollen. Ein MCP-Adapter verwendet dieselben Use Cases. OAuth-Delegation kann später nach Prüfung ergänzt werden.

Redaktionelle Entwürfe bleiben getrennt von persönlichen Rezepten. Publizieren erfordert eine geprüfte deutsche und englische Fassung sowie eine explizite, zusätzliche Redaktionsfreigabe und privilegierte Browseranmeldung. Eine externe Berechtigung kann höchstens Entwürfe liefern.

## Folgen

- Drei unabhängige Freigaben: manueller Import, externe Schnittstelle, redaktioneller Katalog. Keine automatische Aktivierung im Vollmodus.
- Private Kopien bleiben unabhängig. Kein automatischer Zugriff auf Vorrat, Kontoverwaltung oder Operations.
- Keine Modellkosten. Einfache, stabile Schnittstelle; kurze Zugangsdauer und manuelle Aktivierung begrenzen Missbrauch.
- Die Katalogredaktion ist weiterhin ein Vorschlag. Freigabe von Rollen und Veröffentlichung richtet sich nach ADR-0022.

## Bestätigung

Tests prüfen Schema, eindeutige und fehlende Zutaten, Kontotrennung, erneute Anfragen, Berechtigungsentzug, abgelaufene Anmeldung, deaktivierte Funktionen und Publikationsgrenzen. Browser prüft Vorschau und bewusstes Speichern.

## Erneute Prüfung und Referenzen

Bei OAuth, öffentlichen Katalogen, externen Datenabrufen oder automatischer Ernährungsbewertung neu prüfen. [API-Vertrag](../../api/openapi.yaml).
