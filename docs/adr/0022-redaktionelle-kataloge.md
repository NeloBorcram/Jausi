---
status: "vorgeschlagen"
datum: "2026-12-24"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0022: Redaktionelle Rezept- und Zutatenkataloge

Eine eigene Redaktionsrolle soll Kataloge pflegen, ohne private Rezepte oder Vorräte lesen zu dürfen. Die Freigabe und genaue Rollenmatrix sind als T28 offen.

## Kontext und Fragestellung

Der Beispielkatalog erleichtert den Einstieg ([#293](https://github.com/NeloBorcram/Jausi/issues/293)). Rezept- und Zutatenpflege soll getrennt von Kontoverwaltung und privaten Rezepten erfolgen ([#455](https://github.com/NeloBorcram/Jausi/issues/455)).

## Entscheidungskriterien

- Geringste nötige Berechtigungen, stabile Zutaten-IDs und klare Modulgrenzen.
- Reproduzierbare Veröffentlichungen, überprüfbare Verantwortlichkeit, DE/EN und nachvollziehbare Änderungen.
- Einfacher Einstieg ohne Pflichtprofil; keine Garantie zu Allergenen.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Git-gepflegte Kataloge | Kein privilegierter Webzugriff; gut prüfbar | Veröffentlichung nur über Release |
| Eigene Rolle für Redaktion | Pflegbar ohne allgemeine Administration | Zusätzliches Rechte-, Audit- und Publikationsmodell |
| Vorhandene Adminrolle | Weniger Rollen | Unnötig breite Rechte und Vermischung von Aufgaben |

## Entscheidung und Begründung

Empfohlen wird eine separate Rolle `CATALOG_EDITOR` für redaktionelle Ressourcen. Sie ist kombinierbar, aber keine bestehenden Rollen erhalten sie automatisch. Rollenvergabe und frische MFA richten sich nach [ADR-0017](0017-private-verwaltungsaktionen.md); Schreibzugriff erfordert serverseitige Prüfung. Bis zur Freigabe bleiben die Kataloge Git-gepflegt.

## Folgen

- Entwurf, Vorschau, Veröffentlichung und Deaktivierung redaktioneller Rezepte. Nur veröffentlichte Versionen sind im angemeldeten Bereich lesbar. Änderungen beeinflussen keine gespeicherten privaten Kopien.
- Zutaten-IDs bleiben stabil. Referenzierte Zutaten werden nicht gelöscht; Änderungen von Namen und Zuordnung sind versioniert und geprüft.
- Die Redaktion erhält keinen Zugriff auf Kontodaten, Profile, Allergien, private Rezepte oder Vorräte. Aktualisierungen erfordern geprüfte DE/EN-Texte und gültige Zutaten-IDs.
- Änderungen konkurrierender Bearbeiter werden erkannt. Jede Veröffentlichungsaktion wird nachvollziehbar protokolliert, ohne private Nutzerdaten in das Audit aufzunehmen.

## Bestätigung

Geplante Prüfungen: Rolle fehlt oder ist entzogen, MFA fehlt oder ist abgelaufen, unbekannte Zutaten-ID, Konflikt bei gleichzeitiger Bearbeitung und fehlgeschlagene Veröffentlichung. Kein privater Zugriff, keine automatische Rollenvergabe und keine Änderung gespeicherter Rezeptkopien. Zusätzlich prüfen wir Entwurf, Veröffentlichung, Deaktivierung und unveränderte Zutaten-ID.

## Erneute Prüfung und Referenzen

Bei öffentlichem Zugriff, importierten Fremddaten oder erweiterten Ernährungsangaben neu bewerten. Rollen und Audit: [ADR-0013](0013-privilegierte-identitaet.md), [ADR-0014](0014-admin-audit.md), [ADR-0017](0017-private-verwaltungsaktionen.md).
