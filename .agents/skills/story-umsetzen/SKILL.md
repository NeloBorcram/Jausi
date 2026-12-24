---
name: story-umsetzen
description: Führt eine beauftragte Jausi-Story oder Fehlerkorrektur von Akzeptanzkriterien über unabhängige Tests zur überprüfbaren PR-Übergabe.
---

# Story umsetzen

1. Lies AGENTS.md, das Issue, betroffene Anforderungen und relevante Entscheidungen. Nutze den Wegweiser in `docs/team/agent-workflow.md`.
2. Prüfe Blocker, aktuelle Revision und parallele PRs. Grenze Dateien und gemeinsam genutzte Verträge ab; arbeite isoliert.
3. Leite Tests aus Akzeptanzkriterien ab, möglichst unterhalb der E2E-Ebene. Führe diesen Durchgang unabhängig vom Implementierungsdurchgang aus. Prüfe, dass neue Tests den fehlenden Fall erkennen.
4. Implementiere die kleinstmögliche Änderung. API zuerst, falls betroffen; serverseitige Autorisierung, Übersetzungen, Offline-Verhalten und passende Feature-Freigaben beachten.
5. Führe betroffene Prüfungen laut `docs/testing.md` sowie Dokumentationsprüfung aus. Korrigiere Ursachen, statt Tests auszuhebeln.
6. Nur auf Auftrag committen und PR öffnen. Übergabe mit Issue, geänderten Bereichen, Prüfungen, Einschränkungen und Abhängigkeiten; keine ungefragte Freigabe, kein Merge oder Deployment.
