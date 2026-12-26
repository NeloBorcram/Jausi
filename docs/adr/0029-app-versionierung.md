---
status: "vorgeschlagen"
datum: "2026-12-26"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0029: Semantische App-Version und eindeutige Build-Identität

## Kontext und Fragestellung

Nach mehreren Kandidaten und gestaffelten Funktionsfreigaben muss auch auf dem Mobilgerät erkennbar sein, welcher Stand geladen ist. Die bisher unterschiedlichen Maven- und npm-Versionen sind keine eindeutige App-Version. Die Release-Freigaben werden weiterhin anhand des getesteten Artefakts und seiner vollständigen Revision geprüft ([ADR-0010](0010-staging-promotion.md), [ADR-0025](0025-owner-releasebereitschaft.md)); die Version ersetzt weder diese Prüfungen noch die Funktionsfreigaben.

## Entscheidungskriterien

- Eine gemeinsame, lesbare Produktversion für Frontend und Backend.
- Eindeutige Zuordnung des ausgelieferten sowie offline geladenen Bundles.
- Kompatibilität mit älteren JARs beim N-1-Test und mit dem bestehenden Promotion-Prozess.
- Geringer Pflegeaufwand und keine neue Laufzeitabhängigkeit.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| SemVer plus Git-Revision, gemeinsame Datei VERSION | Lesbar, reproduzierbar, prüfbar | Bei Versionswechsel müssen Paketdateien synchronisiert werden |
| Nur Commit-Hash | Eindeutiger Kandidat | Keine verständliche Produktversion oder Einordnung von Änderungen |
| Unabhängige npm- und Maven-Versionen | Keine gemeinsame Pflege | Nutzer und Betrieb sehen keine eindeutige App-Version |

## Entscheidung und Begründung

Vorschlag: Nach [Semantic Versioning 2.0.0](https://semver.org/) zunächst im Entwicklungsbereich `0.MINOR.PATCH` bleiben. Beginnend mit `0.2.0` für den nächsten Kandidaten: MINOR für wesentliche Erweiterungen oder vor 1.0 notwendige inkompatible Änderungen, PATCH für kompatible Fehlerbehebungen. Die erste gemeinsam akzeptierte stabile Veröffentlichung erhält `1.0.0`. Ab dann gelten MAJOR für inkompatible Änderungen, MINOR für kompatible neue Funktionen und PATCH für kompatible Korrekturen. API- und Datenbank-Kompatibilitätsanforderungen bleiben auch vor 1.0 bestehen.

Die Datei `VERSION` ist kanonisch. npm-Paket, npm-Lockdatei (Wurzel) und Maven-Projekt spiegeln den Wert. Die CI prüft die Übereinstimmung. Mehrere Kandidaten dürfen während der Entwicklung dieselbe geplante Version tragen; die exakte Revision unterscheidet sie. Ein unveränderlicher Git-Tag `vMAJOR.MINOR.PATCH` ist erst nach der Freigabe und verifizierten produktiven Auslieferung auf die tatsächlich ausgelieferte Revision zu setzen; bereits veröffentlichte Versionen dürfen nicht erneut verwendet werden. Keine automatische Tag-Erstellung oder Auslieferung durch die Versionsanzeige.

## Folgen

- Staging-Hinweis und Konto zeigen die Version und einen gekürzten CI-Commit-Hash oder die Kennzeichnung „lokaler Build“. Offline zeigt die App die Identität des eigenen Bundles, nicht einen möglicherweise neueren Serverstand.
- Das Release-Manifest enthält zusätzlich die Version. SHA-256- und Revisions-Bindung sowie alle Sicherheits-, Kompatibilitäts- und Freigabeprüfungen bleiben unverändert.
- CI sucht sowohl neue als auch ältere SNAPSHOT-JARs ohne fest codierten Namen und verweigert fehlende oder mehrdeutige Artefakte.
- Die vorgeschlagene Nummerierungs- und Tag-Konvention benötigt gemeinsame Bestätigung; die technische Versionsanzeige ist davon unabhängig prüfbar.

## Bestätigung

Geplant: Abgleich der vier Versionsangaben, Unit-Tests mit gültiger/ungültiger CI-Revision und in beiden Oberflächensprachen, Test des Release-Manifests mit tatsächlichem Paket-Hash, Prüfung des N-1-JAR-Lookups für alte und neue Versionsnamen. Nach Auslieferung zusätzlich Stichprobe auf Staging und Produktion mit angezeigter Revision und Manifest.

## Erneute Prüfung und Referenzen

Vor der ersten stabilen Veröffentlichung und bei geändertem Release- oder Kompatibilitätsprozess. Siehe [Implementierung](../implementation.md#azure-und-releases) und [ADR-0011](0011-kompatibilitaet-und-schema-versionierung.md).
