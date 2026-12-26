---
status: "vorgeschlagen"
datum: "2026-12-26"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0028: Gezielte Freigaben für Beta-Tester und ausgewählte Konten

**Kurzfassung:** Für #564 werden zwei Zielgruppen der Laufzeitfreigaben ergänzt. Beta-Tester sind eine nicht privilegierte Produktrolle, keine Identity-Provider-Rolle. Gültig zunächst nur für freigegebenes geschütztes Staging.

## Kontext und Fragestellung

[ADR-0023](0023-funktionsfreigabe.md) trennt Funktionsfreigaben von Zugriffsrechten. [ADR-0027](0027-laufzeitfreigaben.md) kennt NONE, NEW und ALL. Gezielte Erprobung muss FR-16 und NFR-06 berücksichtigen. Private Inhalte und Identitätsrechte bleiben unberührt.

## Entscheidungskriterien

- Serverseitige Zuweisung an stabile Konto-IDs; keine Browserrollen und keine neuen Privilegien.
- Revisionsprüfung, nachvollziehbare Änderungen, Löschung der aktiven Zuweisungen bei Kontolöschung.
- Keine zusätzlichen Dienste, kein Einblick in private Inhalte.

## Erwogene Optionen

| Option | Vorteile | Nachteile |
| --- | --- | --- |
| Identity-Provider-Rolle | Zentral sichtbar | Vermischt Produktzugang und Zugriffsrechte; zusätzliche Identitätsfreigabe |
| Datenbank-Zielgruppen | Getrennt, jederzeit entziehbar, passt zu bestehender Freigabe | Migration und Verwaltung erforderlich |
| Startkonfiguration | Ohne neue Tabellen | Neustart und keine einfache Verwaltung |

## Empfehlung

Globale Beta-Mitgliedschaft (BETA), einzelne Kontogruppen pro Funktion (SELECTED). Beide begrenzen nur die optionale Sichtbarkeit; andere Freigaben bleiben notwendig. Bei SELECTED ohne Konten sieht niemand die Funktion. Beim Wechsel zu einer anderen Zielgruppe wird die Auswahl gelöscht.

ADMIN und OWNER dürfen die Produktgruppen verwalten. Die bestehende geschützte Benutzersuche liefert ausschließlich ihre erlaubten Treffer. Die Gruppen-ID-Liste enthält keine E-Mail-Adressen. Die Freigabe eines Oberflächenpfads ist keine Verwaltung des Zielkontos; sie ändert weder Rollen noch Identität.

Zusätzlich gelten `jausi.experience.targets.enabled=true`, `jausi.experience.targets.exposure-approved=true`, `security-approved=true` und `privacy-approved=true` unter demselben Präfix. Verwaltungszugriff verlangt die bereits freigegebene Benutzersuche und Auditierung. Ohne diese Bedingungen keine gezielte Aktivierung.

## Folgen

Je Gruppe maximal 100 unterschiedliche positive, existierende Konto-IDs. Änderungen ersetzen die Liste atomar mit erwarteter Revision. Die Datenbank entfernt Mitgliedschaften bei Kontolöschung. Der unveränderliche Änderungsverlauf enthält nur interne IDs, Revision und Zeit, keine E-Mail-Adressen.

Die bisherigen Zielgruppen und Staging-Vorgaben bleiben erhalten. Eine Beta-Zuweisung allein verändert die bestehende BASIC/BETA/FULL-Standardstufe nicht. Keine Identitäts-, Operations- oder Produktionsänderung.

## Bestätigung

Tests für unberechtigte und konkurrierende Änderungen, ungültige IDs, leere Auswahl, Entzug, Kontolöschung, Migration, Audit und Oberflächenverhalten. Geräte- und Freigabeprüfung bleiben getrennt.

## Erneute Prüfung und Referenzen

Vor Produktionsfreigabe, Änderung der Zugriffsrollen oder zusätzlicher Datenverarbeitung erneut prüfen. Siehe #564, #557 und ADR-0023.
