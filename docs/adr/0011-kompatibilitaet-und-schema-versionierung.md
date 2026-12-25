---
status: "vorgeschlagen"
datum: "2026-12-23"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0011: Kompatible Releases und Schema-Versionierung

## Kontext und Fragestellung

Staging prüft einen Release vor der Promotion. Änderungen am Datenmodell können den Rückweg verhindern ([ADR-0010](0010-staging-promotion.md)). Bei der Auth-Epic betrifft dies auch bereits verknüpfte Konten ([ADR-0009](0009-keycloak-identitaet.md)). Nutzerdaten und Zugriffsschutz müssen erhalten bleiben (NFR-06).

## Entscheidungskriterien

- Vorherige unterstützte App-Version kann Daten des neuen Schemas nutzen.
- Inkompatible Änderungen sind explizit und erfordern einen geprüften Wiederherstellungsplan.
- CI prüft die Verträglichkeit ohne Produktionsdaten oder zusätzliche externe Dienste.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Nur identische Migrationen zum Rollback | Einfach, konservativ | Auch kompatible Erweiterungen blockieren den Rückweg |
| Expand–Migrate–Contract mit N−1-Prüfung | Schrittweise Änderungen, nachweisbarer Rückweg | Mehraufwand für Tests und Übergangslogik |
| Rückmigration des Schemas bei jedem Rollback | Altes Schema wird wiederhergestellt | Datenverlust und komplexe Rückmigrationen |

## Entscheidung und Begründung

Empfohlen sind Semantic Versioning (SemVer) für den API-Vertrag, unveränderliche Flyway-Migrationen und Expand–Migrate–Contract. Die Versionsnummer der Anwendung beweist keine Schema-Kompatibilität. Eine Schema-Major-Grenze kennzeichnet künftig bewusst inkompatible Änderungen; sie ist unabhängig von der Migrationsnummer.

Erweiterungen zuerst kompatibel einführen, Daten und Verbraucher schrittweise umstellen, alte Strukturen separat entfernen. Vor dem Entfernen die bisherigen Verbraucher und gespeicherten Daten berücksichtigen. Feature Flags dürfen irreversible Änderungen nicht verschleiern.

## Folgen

- N−1 ist die unmittelbar vorherige unterstützte Anwendung. Die CI baut die Basisrevision eines PR beziehungsweise den vorherigen main-Stand eines Pushs.
- Beim manuellen Lauf kann eine konkrete frühere Revision angegeben werden. Ein neu gebauter Stand ersetzt nicht das nachweislich laufende Produktionsartefakt.
- CI prüft lokale Anmeldung, Kontentrennung und persistierte Änderungen: alt → neu → alt → neu auf derselben leeren Testdatenbank. Staging wartet auf diesen Test.
- Der Test deckt nicht alle Schnittstellen, Identity-Umschaltungen oder Migrationen ab. Die vollständige API-Kompatibilitätsprüfung und ein Schema-Major-Manifest sind Folgearbeiten.
- Der Freigabeschutz in ADR-0010 bleibt unverändert. Erst ein separat geprüfter Betriebsablauf darf Rückwege über kompatible Migrationen erlauben.

## Vorbereitete Artefaktbindung

Manuelle Releases paketieren Identity-Dateien getrennt vom JAR. Das App-Manifest bindet die Identity-Prüfsumme an dieselbe Revision. Das Archiv enthält keine privaten Umgebungsdateien und wird nicht automatisch installiert. Ein lesender Readiness-Review prüft Artefakte und zeitgebundene Betreiberbelege. Er ersetzt keine fachliche Abnahme oder Produktionsfreigabe; siehe [Betriebsnachweise](../team/production-readiness.md).

## Bestätigung

Die CI muss einen Fehler bei inkompatiblen Daten oder fehlgeschlagenem Start melden. Die vorherige App muss mit dem migrierten Datenbestand lesen und schreiben können. Für Schema-Major-Wechsel sind Wartungsfenster, Sicherung und Wiederherstellung vorab zu prüfen.

## Erneute Prüfung und Referenzen

Bei Wechsel des Datenbank- oder Identitätsdienstes neu bewerten. [SemVer](https://semver.org/lang/de/spec/v2.0.0.html), [Parallel Change](https://martinfowler.com/bliki/ParallelChange.html). Teamfreigabe: [T21](../team/teamfragen.md#offen).
