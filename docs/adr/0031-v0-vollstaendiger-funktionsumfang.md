---
status: "vorgeschlagen"
datum: "2026-12-26"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0031: Vollständiges Nutzererlebnis und kurze v0-Release-Wege

## Kontext und Fragestellung

Staging und Produktion sollen während v0 denselben Produktumfang erhalten. Bisher verhindern unterschiedliche Startparameter den Zugriff selbst für berechtigte Owner. Manueller VPS-Zugriff für die Produktfreigabe verlangsamt die Entwicklung.

## Entscheidungskriterien

- Keine manuelle Aktivierung regulärer Produktfunktionen; dieselben Standardwerte in beiden Umgebungen.
- Rollen, Kontogrenzen, Revisionen, Audit, Datenschutz und bestehende Schutzmechanismen bleiben erhalten.
- Exakt getestetes Artefakt, N-1-Kompatibilität, gesicherte Datenbank und kontrollierte Migrationen bleiben Voraussetzung für Releases.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Bisherige Freigabevariablen | Gesonderte Freigaben pro Umgebung | Konfigurationsdrift, wiederholte manuelle Arbeit |
| Gemeinsamer v0-Produktmodus | Sofort nutzbar; Zielgruppen zentral einstellbar | Team muss Funktionsexposition früh prüfen |

## Entscheidung und Begründung

Empfehlung: `jausi.experience.full=true` als gemeinsamer Standard. Unveränderte Feature-Datensätze der Revision 0 mit Zielgruppe NONE gelten als ALL. Explizite Entscheidungen ab Revision 1 bleiben erhalten. Die fünf registrierten Produktpfade sind über die Administration steuerbar, einschließlich neuer Konten, Beta-Tester und ausgewählter Konten. Der Modus erweitert keine Kontorolle oder Identity-Service-Credentials; privilegierte Identity-Schreibaktionen bleiben getrennt.

Der Produktionsworkflow erhält `v0-app`: Owner-Entscheidung über GitHub, genau dieselbe erfolgreiche CI-Ausführung mit Staging-Abnahme und N-1-Nachweis, exakte Baseline und Artefaktprüfung, Erhalt der vorhandenen OIDC-Konfiguration. Der fest begrenzte Produktionshelfer erhält `promote-v0` für ausschließlich additive Migrationen und `backup-production` für eine Sicherung. Der bisherige Migrationsmarker bleibt beim alten Release-Befehl unverändert. Die neuen Befehle setzen eine einmalige autorisierte Installation des aktualisierten Root-Helfers voraus; ein GitHub-Merge ändert diesen Helfer nicht.

## Folgen

- Kein erneutes Setzen von Produktfreigabevariablen nach einem Deployment.
- `jausi.experience.full=false` stellt bei Bedarf die alten Konfigurationsgrenzen wieder her.
- Die bestehende geschützte Produktionsumgebung und ihr eigener SSH-Schlüssel bleiben getrennt. Keine allgemeine Shell oder Rechteerweiterung.
- Automatisierte Release-Prüfungen ersetzen keine Geräte- oder vollständige Identity-Abnahme.

## Bestätigung

Backend-Regressionen für beide Umgebungen, Rollen und Zielgruppen; Release-Tests mit simulierten Befehlen. Live-Prüfung mit entbehrlichen Konten und tatsächlich ausgerollter Revision bleibt separat.

## Erneute Prüfung und Referenzen

Vor v1, beim Einsatz produktiver Nutzer oder bei Änderungen der Identity- und Betriebsarchitektur erneut prüfen. [ADR-0027](0027-laufzeitfreigaben.md), [ADR-0028](0028-gezielte-freigaben.md), [ADR-0030](0030-ci-pruefprofile.md).
