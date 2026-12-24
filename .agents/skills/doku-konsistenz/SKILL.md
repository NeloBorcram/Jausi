---
name: doku-konsistenz
description: Prüft die gepflegten Projektdokumente (README, requirements, mvp, ai-usage, personas) und weitere Dateien in docs/ gegeneinander auf Widersprüche, veraltete Stände, kaputte Links und Anker sowie die Eintragsregeln im AI-Protokoll. Verwenden nach jeder größeren Dokumentationsänderung und vor einem Commit.
---

# Dokumentation auf Konsistenz prüfen

**Status:** Vorschlag vom 13.11.2026, am 02.12.2026 auf das Prüfskript umgestellt. Das Team kann den Skill anpassen.

## Automatisch

`python3 scripts/check-docs.py` ausführen (läuft auch in der CI). Es prüft Pflichtdokumente, relative Links und Anker, den MVP-Umfang in `docs/mvp.md` gegen die Must-Einträge in `docs/requirements.md`, die Story Map, die Stories der Personas, die Wörter aus „Nicht verwenden“ im Abschnitt „Begriffe“ den ADR-Status zwischen ADR und Übersicht sowie Wortbudgets und Sätze über 40 Wörter. `git diff --check` und den API-Vertrag prüft die CI.

## Von Hand

Nur, was ein Skript nicht beurteilen kann:

1. **Inhaltliche Widersprüche:** README („Geplanter Funktionsumfang“, „Bewusst nicht im MVP“), Personas („Erkannte Lücke“), Risiken in `requirements.md` und `architecture.md` passen zu den aktuellen Anforderungen und ADRs.
2. **Anwendungsfälle:** Jede Story gehört zu mindestens einem Anwendungsfall.
3. **Status an einer Stelle:** Phasenstand, ADR-Status und Teamentscheidungen stehen nur in `docs/team/kursvorgaben.md`, `docs/adr/README.md` und `docs/team/teamfragen.md` (Regel in `AGENTS.md`); neue Wiederholungen melden.

Bei wesentlichem AI-Beitrag das [Protokollverfahren](../../../docs/team/agent-workflow.md#ai-protokoll) beachten.

## Ausgabe

Liste der Befunde mit Datei und Zeile. Wenn alles passt, ausdrücklich „Keine Befunde“ melden, mit der Liste der geprüften Punkte.

## Regeln

- Nur melden, nicht ändern, außer der Nutzer bittet darum.
- Prüfungen, die nicht ausgeführt werden konnten, als solche nennen.
