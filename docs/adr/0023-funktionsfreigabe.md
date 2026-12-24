---
status: "angenommen"
datum: "2026-12-24"
entscheidende: ["Manuel"]
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0023: Stufen der Funktionsfreigabe

Serverseitige Freigabestufen BASIC, BETA und FULL steuern Sichtbarkeit und persönliche Schalter, niemals Zugriffsrechte. Die kontrollierte Umsetzung gilt für geschütztes Staging; keine Produktivaktivierung.

## Kontext und Fragestellung

Stabile Funktionen sollen für alle angemeldeten Konten verfügbar sein. Neue Funktionen benötigen kontrollierte Erprobung ohne Abstriche bei FR-16 und NFR-06. Die vorhandene Vorschau-Auswertung und [Staging-Freigabe](0010-staging-promotion.md) bleiben bis zur kontrollierten Einführung unverändert.

## Entscheidungskriterien

- Sichere Voreinstellungen, feste Umgebungsgrenzen, unabhängige Prüfung der Berechtigungen.
- Kein Vertrauen in Browserdaten, Feature-Schalter, Hostnamen oder vom Nutzer gesendete Rollen.
- Kein Zugriff auf fremde Daten oder Aktivierung sensibler Funktionen ohne deren eigene Freigabe.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Einzelne Schalter ohne Stufen | Kleiner bestehender Mechanismus | Keine verständliche gemeinsame Sichtbarkeit und kein abgestufter Zugang |
| Freigabestufen getrennt von Zugriffsrollen | Verständliche Auswahl, gezielte Erprobung | Zusätzliche serverseitige Auswertung und Testmatrix |
| Berechtigungsrollen direkt für Funktionen | Bestehende Rollen nutzbar | Vermischt Oberflächenfreigabe und sicherheitskritische Rechte |

## Entscheidung und Begründung

| Stufe | Bedeutung |
| --- | --- |
| BASIC | Geprüfte öffentliche Funktionen; keine Experimente. Standard für Produktionskonten. |
| BETA | Zusätzlich ausdrücklich freigegebene Beta-Funktionen. |
| FULL | Zusätzlich ausdrücklich freigegebene Entwicklungsvorschau. |

Die Stufen sind keine Identity-Provider-Rollen. Höhere Stufen werden serverseitig zugewiesen. Wirksame DEV-, ADMIN- oder OWNER-Rollen erhalten für freigegebene Funktionen FULL. Alle Privilegien bleiben nach [ADR-0013](0013-privilegierte-identitaet.md) separat geschützt.

Nur nach bestätigter geschützter Staging-Grenze und regulärer Anmeldung gilt dort FULL als Standard. Die Umgebung stammt aus vertrauenswürdiger Serverkonfiguration; eine unbekannte Konfiguration sperrt die Vorschau. Aufrufe ohne bestätigten Sitzungs- oder Staging-Nachweis erhalten keine Hinweise.

| Darstellung | Verhalten |
| --- | --- |
| HIDDEN | Kein Hinweis in Oberfläche oder API. |
| VISIBLE_LOCKED | Sichtbar und serverseitig an oder aus; keine persönliche Änderung. |
| VISIBLE_TOGGLEABLE | Sichtbar und serverseitig erlaubt; persönliche Abwahl oder Wiederwahl. |

Registrierte Funktionen besitzen Mindeststufe, Umgebungsfreigabe und Darstellungsregel. Der globale Kill-Switch sowie fehlende Sichtbarkeits-, Sicherheits- oder Datenschutzfreigaben verbergen die Funktion unabhängig von der Stufe. Ein Schalter kann nur serverseitig erlaubte Nutzung einschränken, nicht erweitern.

## Folgen

- Keine automatische Rechtevergabe, API-Freigabe, Datenverarbeitung oder Änderung des MVP-Umfangs. Jede Fachoperation prüft ihre Zugriffsrechte weiter selbst.
- Der einfache Vorratsmodus QUICK bleibt unverändert und ist keine Vorschaufunktion. DETAILED ist zunächst nur als FULL-Vorschau für geschütztes Staging vorbereitet. Erst eine gesonderte Umfangsfreigabe und alle technischen Freigaben erlauben die Auswahl. Ohne sie fällt jede persönliche Wahl auf QUICK zurück. Mengen und Verbrauchsbuchung bleiben außerhalb des [MVP](../mvp.md).
- Freigabestufen und persönliche Schalter benötigen einen getrennten Daten- und API-Vertrag. Entscheidungen und Änderungen müssen nachvollziehbar sein.
- Der Server bewertet die aktuelle Sitzung bei jedem Abruf. Fehlende, veraltete oder ungültige Daten führen zu keiner Vorschau. Die Oberfläche speichert keine privilegierte Freigabe offline.

## Bestätigung

Geplant: Testmatrix aus Stufen, wirksamen Rollen, Umgebungen und Darstellungsregeln. Kill-Switch, fehlende Sicherheits- oder Datenschutzfreigabe, falsche Staging-Grenze und ungültige Sitzung müssen jede Vorschau sperren. Persönliche Abwahl ändert keine Berechtigung. Die geschützte Staging-Grenze separat nachweisen; ein Hostname ist kein Nachweis.

## Erneute Prüfung und Referenzen

Bei Änderungen an Rollengrenzen, Freigabe- oder Datenschutzanforderungen erneut prüfen. Ergänzt ADR-0010 und ADR-0013; der bestehende Feature-Schalter bleibt bis zur kontrollierten Laufzeitverdrahtung unverändert.
