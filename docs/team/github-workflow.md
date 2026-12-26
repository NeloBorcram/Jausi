# Zusammenarbeit auf GitHub

**Kurzfassung:** Jede Änderung läuft über einen kurzen Branch und einen Pull Request. In 0.x prüft Manuel selbst und entscheidet über den Merge; CI schützt `main`.
Eine Story ist ein Branch, ein PR, möglichst klein.
Mehrere Personen und Agenten arbeiten parallel, jeweils im eigenen Worktree.

## Ablauf je Story

1. **Issue wählen:** nur Issues ohne offenes „Blocked by“; im Issue sich selbst zuweisen.
2. **Branch im eigenen Worktree** vom neuesten Stand, Name `feat/<issue>-<kurz>`:

   ```powershell
   git fetch origin
   git worktree add ..\jausi-5 -b feat/5-rezept-anlegen origin/main
   ```

3. **Tests zuerst:** aus den Akzeptanzkriterien des Issues ableiten, in einem eigenen AI-Durchgang, dann den Code (Regel in [AGENTS.md](../../AGENTS.md)).
4. **Nur eigene Dateien ändern.** Gemeinsame Dateien (`pom.xml`, `package.json`, Migrationen, Security-Konfiguration, Router) nur nach Absprache und in einem eigenen kleinen PR.
5. **Vor dem PR** auf den neuesten Stand bringen und lokal prüfen, was auch die CI prüft:

   ```powershell
   git fetch origin; git rebase origin/main
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build.ps1
   python scripts\check-docs.py
   ```

6. **PR öffnen** mit „Closes #…“ und der Checkliste aus der PR-Vorlage. Manuel prüft den Diff und die CI-Ergebnisse; weitere Reviews sind freiwillig. Erst nach seiner Freigabe **Squash and merge**. GitHub löscht den gemergten Head-Branch automatisch; lokale Worktrees erst nach Prüfung auf offene Änderungen entfernen.
7. **Nach jedem Merge** holen alle, die weiterarbeiten, den neuen Stand (`git fetch origin; git rebase origin/main`). Gemergt wird in der Reihenfolge der Abhängigkeiten aus den Issues.

PRs bleiben klein (Richtwert unter 400 geänderte Zeilen) und leben Stunden bis höchstens zwei Tage. Das Backlog sind die [GitHub Issues](https://github.com/NeloBorcram/Jausi/issues) im Milestone „Phase 3 – MVP“.

## Native GitHub-Stacks

Bei mehreren abhängigen PRs jeweils den Head des Vorgängers als Base verwenden, vom untersten PR auf `main` ausgehend. Alle Branches liegen im selben Repository.

- Mit der offiziellen GitHub-CLI-Erweiterung `gh stack`: `gh stack init BRANCH`, committen, je nächste Schicht `gh stack add BRANCH`, committen, danach `gh stack submit`.
- Bei bereits offenen PRs: auf GitHub **Preview stack** öffnen, vollständige Reihenfolge prüfen und **Create stack** bestätigen. Neue Schichten über **Add to stack** hinzufügen; existierende Schichten nicht erneut erstellen.
- Erfolg erst melden, wenn die native Stack-Ansicht und alle erwarteten PRs sichtbar sind. Direktlink zur Stack-Ansicht (`/stack/…`) an Manuel geben. Eine Liste, ein Kommentar oder allein passende Base-Branches ist kein registrierter Stack.
- Fehlt dem verwendeten Werkzeug die Stack-Funktion, die GitHub-Weboberfläche nutzen. Falls beides nicht möglich ist, ausdrücklich als unregistrierte Kette kennzeichnen.
- Review und erforderliche CI jeder Schicht beachten. Nicht auf ungemergte Vorgänger-Branches mergen. Native Stack-Merge-Funktionen nur nach ausdrücklichem Auftrag nutzen; danach Basis, verbleibende Schichten und Checks neu prüfen.

[GitHub: Creating stacked pull requests](https://gh.io/stacks-overview).

## Prüfungen in der CI

**App CI & Staging Deployment** ([app-ci.yml](../../.github/workflows/app-ci.yml)) zeigt alle Prüfungen in einem Lauf:

- **Repository checks:** Dokumentation, API-Vertrag, Konfiguration und Formatfehler.
- **Frontend / Backend:** Bei Pull Requests auf beliebige Basiszweige und Push auf main laufen die Prüfungen der betroffenen App-Teile.
- **Browser fixture checks (Chromium):** Betroffene App-Änderungen prüfen kritische Katalog-, Tastatur-, Verwaltungs- und Assistentenpfade in Chromium mit synthetischen API-Antworten.
- **Quality gate:** Erforderliche Prüfungen müssen erfolgreich sein; nur gezielt ausgelassene Prüfungen sind zulässig. Die Laufzusammenfassung zeigt Version, Revision, Job-Ergebnisse und getrennte Produktions-Promotion.

### Release-Test

Mehrere Stories können in 0.x gemeinsam nach Staging gelangen. Die CI samt Browser-Smoke und N−1-Prüfung wird auf main manuell gestartet. Mit `full_browser_suite=true` läuft die gesamte Browser-Suite verbindlich. Unit-, API- und Datenbank-Prüfungen bleiben verpflichtend. Nur das geprüfte Artefakt darf bei erfolgreichem Gate in [Staging](staging-release.md) laufen; abgebrochene Läufe sind ausgeschlossen.

Maven nutzt einen Fingerabdruck der Auflösungsdaten und Maven-Wrapper-Version; ein reiner Jausi-Versionswechsel verwirft den Cache nicht. Nur eindeutig vorübergehende Artefaktauflösungsfehler werden höchstens zweimal mit exponentieller, begrenzter Wartezeit und Zufallsanteil wiederholt. Prüf-, Integritäts- und Berechtigungsfehler stoppen unmittelbar.

### CI-Gesundheit vergleichen

`python3 scripts/ci_health.py --limit 30` liefert Ergebnisanzahlen sowie Median (p50) und 95. Perzentil der Laufzeiten, inklusive Warteschlange. Mit `--per-job --limit 10` kommen einzelne Job-Laufzeiten aus Start- und Endzeit hinzu. Diese Option fragt auch erfolgreiche Läufe ab und kostet mehr API-Aufrufe; `--json` dient dem maschinellen Vergleich.

Ausgangsmessung: [fehlgeschlagener Release vom 26.12.2026](https://github.com/NeloBorcram/Jausi/actions/runs/51988579138), 6m31s bis zur Validierung ohne Auslieferung und vorangehende Warteschlange. Ein Lauf ist kein garantierter Zielwert. Parallelzeiten nicht addieren; Stichprobengrößen und Unterschiede im Testumfang berücksichtigen.

**Production - Promote / Rollback** ([netcup-deploy.yml](../../.github/workflows/netcup-deploy.yml)) übernimmt die geprüfte Revision nur auf manuellen Auftrag. Die [Staging-Abnahme](staging-acceptance.md) prüft zusätzlich Erreichbarkeit und Zugangsgrenzen. Fachliche Abnahme bleibt erforderlich.

## Schutz für main aktivieren

[Ruleset main.json](../../.github/rulesets/main.json) ist die Vorlage für den aktuellen Entwicklungsmodus:

- Pull Request und erfolgreicher **Quality gate** sind Pflicht.
- Der Entwicklungsregelsatz verlangt keine allgemeine Pflichtfreigabe. Manuel entscheidet über den Merge; GitHub erlaubt keine eigene formelle PR-Freigabe.
- Kein Zwang, jeden offenen Branch nach jedem anderen Merge zu aktualisieren. Konflikte und Integrationsfehler werden vor der Release-Freigabe behoben.
- Direkte Pushes, Force-Pushes und Löschen von main sind gesperrt; keine regulären Ausnahmen.

Das [aktive Ruleset](https://github.com/NeloBorcram/Jausi/settings/rules/30424170) entspricht der Vorlage. Zur Wiederherstellung importiert ein Repository-Admin die Vorlage unter **Settings → Rules → Rulesets → New ruleset → Import a ruleset**. Die Quelle des erforderlichen Checks ist GitHub Actions.

### Schutz privilegierter Änderungen

Die Vorlage [sensitive.json](../../.github/rulesets/sensitive.json) ergänzt den Entwicklungsregelsatz. Nach Merge von [CODEOWNERS](../../.github/CODEOWNERS) importiert Manuel sie als aktiven separaten Ruleset; der bestehende Ruleset bleibt unverändert. Betroffen sind Workflows, Betriebs- und Identitätsinfrastruktur sowie ihre Schutzkonfiguration. Code-Owner-Review gilt nur für diese Pfade; übrige Entwicklungsaufgaben bleiben unverändert.

Nur Manuel darf im ergänzenden Ruleset per Pull Request umgehen, damit eigene PRs möglich bleiben. Das Quality gate und das Verbot direkter Pushes gelten weiterhin. Veraltete Reviews bei neuen Commits verfallen.

Secrets für Staging, Produktion und Operations liegen ausschließlich in ihren Environments. Repository-Variablen sind für Mitwirkende änderbar. Produktion und Operations benötigen Manuels Environment-Freigabe ohne Admin-Bypass; Staging bleibt getrennt.

Spätestens vor der ersten stabilen Version gemeinsame Review-Pflicht, aktuelle Basisrevision, Merge Queue und strengere Funktionsfreigaben mit dem Team prüfen. Eine Freigabe für Produktion bleibt von diesem Entwicklungsmodus getrennt.

Hosting und Release-Ablauf: [hosting.md](../hosting.md) und [ADR-0004](../adr/0004-ausfuehrbare-basis.md). Anleitung von GitHub: [Rulesets erstellen und importieren](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).
