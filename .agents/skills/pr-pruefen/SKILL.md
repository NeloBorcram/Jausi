---
name: pr-pruefen
description: Prüft einen Pull Request oder eine PR-Serie auf Diff, Akzeptanzkriterien, CI, tatsächliche Reviews, Konflikte und Abhängigkeiten; ändert ohne Auftrag nichts.
---

# PR prüfen

1. Ermittle aktuelle Basis und Head-SHA, Draft-Status, Merge-Konflikte, Reviews, offene Threads und die jüngsten Checks für genau diesen Head.
2. Lies den Diff, das Issue und die relevanten Regeln. Prüfe API-Vertrag, Autorisierung, Migrationen, Testabdeckung und unerwartete Änderungen je nach Umfang.
3. Bei roter CI: fehlgeschlagenen Job, Schritt und konkrete Ursache aus Logs ermitteln. Erwartetes Skipping ist kein Fehler. Wiederholung nur bei begründetem transientem Fehler.
4. Unterscheide Review-Befunde, GitHub-Freigabe, grüne CI, Merge-Bereitschaft und tatsächlichen Merge. Keine erfundene Selbstfreigabe.
5. Bei mehreren PRs Abhängigkeiten und geteilte Dateien betrachten; sichere Reihenfolge nennen und nach jedem Merge neu prüfen.
6. Melde Befunde nach Schwere mit Datei/Zeile oder Check-Link, konkrete nächste Schritte und nicht geprüfte Punkte. Änderungen, Merge oder Release nur auf jeweiligen Auftrag.
