# Wegweiser für Entwicklungsaufgaben

**Kurzfassung:** Ein frischer Kontext beginnt bei AGENTS.md und dem konkreten Issue.
Dieser Wegweiser zeigt die relevanten Einstiegspunkte; Code, Tests, Verträge und genehmigte Entscheidungen bleiben maßgeblich.

## Repository-Karte

```mermaid
flowchart LR
  UI["Vue: frontend/src"] --> CLIENT["api/client.ts"]
  CLIENT --> API["Spring: backend/src/main/java/at/jausi"]
  SPEC["api/openapi.yaml"] -. Vertrag .-> CLIENT
  SPEC -. Vertrag .-> API
  API --> DB["db/migration: PostgreSQL"]
  UI --> MATCH["Matching / Offline"]
  TEST["Unit / Integration / E2E"] -. prüft .-> UI
  TEST -. prüft .-> API
  CI["GitHub Actions"] --> ART["Geprüftes Artefakt"]
  ART --> ST["Staging auf Auftrag"]
  ST --> PROD["Manuelle Promotion"]
```

| Aufgabe | Zuerst lesen | Einstieg im Code und Tests |
| --- | --- | --- |
| Vorrat, Rezepte, Katalog, Matching | [Anforderungen](../requirements.md), [API](../api.md) | `frontend/src/{pantry,recipes,matching,pages,components}`, Java-Pakete `pantry,recipes,catalog` |
| Konto, Identität, Administration, Flags | [Identity](identity.md), passende [ADRs](../adr/README.md) | `frontend/src/account`, `pages/admin`, Java-Pakete `account,security,audit,feature` |
| Oberfläche, Navigation, Übersetzung | [Branding](../branding.md), [Tests](../testing.md) | `frontend/src/{pages,components,i18n,theme,router.ts}`, zugehörige Tests |
| Daten und Schnittstellen | [Datenmodell](../datenmodell.md), [OpenAPI](../../api/openapi.yaml) | `backend/src/main/resources/db/migration`, `frontend/src/api`, Integrationstests |
| Entwicklung, CI, Release | [Einrichtung](../implementation.md), [GitHub-Ablauf](github-workflow.md), [Staging](staging-release.md) | `scripts/`, `.github/workflows/`, `infra/` |

Mit Git und Python 3 zeigt `python3 scripts/repo-map.py` die tatsächlich vorhandenen Modulpfade.
`python3 scripts/repo-map.py pantry --limit 6` sucht passende Dateinamen pro Bereich, einschließlich Tests.
Die Karte listet nur Pfade, keine Dateiinhalte, und ist kein vollständiger Abhängigkeitsgraph.
Bei Connector-Zugriff ohne Checkout anhand der Tabelle gezielt Verzeichnisse und Dateien lesen.

## Skills nach Bedarf

| Aufgabe | Skill |
| --- | --- |
| Story umsetzen | [story-umsetzen](../../.agents/skills/story-umsetzen/SKILL.md) |
| PR und CI prüfen | [pr-pruefen](../../.agents/skills/pr-pruefen/SKILL.md) |
| Architekturentscheidung | [adr-anlegen](../../.agents/skills/adr-anlegen/SKILL.md) |
| Fachliche Anforderungen prüfen | [anforderungen-pruefen](../../.agents/skills/anforderungen-pruefen/SKILL.md) |
| Dokumentation prüfen | [doku-konsistenz](../../.agents/skills/doku-konsistenz/SKILL.md) |

## Übergabe und Lernen

- Neue Sitzung: aktuellen Stand aus Issue, Branch, PR-Diff, Prüfungen und offenen Kommentaren rekonstruieren, nicht aus alten Chat-Aussagen.
- Bei Übergabe: Ziel, Issue/PR, Branch und Revision, erledigte und offene Punkte, Prüfresultate, Blocker und nächsten Schritt im Issue oder PR festhalten.
- Nur wiederholt nützliche Erkenntnisse als kurze Regel, Skill oder Verweis in der zuständigen Quelle aufnehmen. Keine Sitzungsprotokolle, Geheimnisse oder riesigen Dateilisten in AGENTS.md.
- Bei einem Meilenstein oder wiederkehrenden Agentenfehler Links, Arbeitsabläufe und Skills prüfen. Veraltetes entfernen; neue Werkzeuge nur bei belegtem Nutzen.
- Keine Abhängigkeit von einem bestimmten AI-Client, privaten Arbeitsverzeichnis oder externen Indexdienst.

## Dokumentation

- Kursdokumente direkt in `docs/`, Teamdokumente in `docs/team/`. Neue Markdown-Dateien und Ordner bewusst in `scripts/check-docs.py` eintragen und im PR begründen.
- Kurzfassung oben (höchstens fünf Zeilen), kurze Sätze (25 Wörter anstreben, mehr als 40 lehnt die Prüfung ab), ein Gedanke pro Satz. Ein ADR umfasst etwa eine Seite.
- IDs nur zur Orientierung; mehrere Verweise bündeln. Listen und Tabellen statt Fülltext. Keine Historie im Fließtext; dafür Git, ADR und AI-Protokoll. Wortbudgets einhalten, bei Platzmangel kürzen.
- Phasenstand nur in [Kursvorgaben](kursvorgaben.md), ADR-Status nur in [Übersicht](../adr/README.md) und ADR-Frontmatter, Teamentscheidungen nur in [Teamfragen](teamfragen.md). Andere Dokumente verlinken, statt Status, Datum oder Zähler zu wiederholen.

## AI-Protokoll

Ein Eintrag pro wesentlicher Aufgabe oder Sitzung in [ai-protokoll.md](ai-protokoll.md), höchstens zwei Sätze (AI-Beitrag, menschliche Entscheidung).
Folgeschritte derselben Aufgabe im Eintrag bündeln, nicht pro Arbeitsschritt protokollieren.
Ein eigener Doku-PR pro Sitzung, nicht ein Eintrag pro Änderungs-PR. Abgelehnte Vorschläge mit Begründung festhalten.
Keine persönlichen Daten oder Zugangsdaten protokollieren.
