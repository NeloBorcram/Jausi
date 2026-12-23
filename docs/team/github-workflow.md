# Zusammenarbeit auf GitHub

**Kurzfassung:** Jede Änderung läuft über einen kurzen Branch und einen Pull Request mit Review; `main` bleibt immer lauffähig.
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

6. **PR öffnen** mit „Closes #…“ und der Checkliste aus der PR-Vorlage. Ein anderes Teammitglied prüft; danach **Squash and merge**, Branch und Worktree löschen.
7. **Nach jedem Merge** holen alle, die weiterarbeiten, den neuen Stand (`git fetch origin; git rebase origin/main`). Gemergt wird in der Reihenfolge der Abhängigkeiten aus den Issues.

PRs bleiben klein (Richtwert unter 400 geänderte Zeilen) und leben Stunden bis höchstens zwei Tage. Das Backlog sind die [GitHub Issues](https://github.com/NeloBorcram/Jausi/issues) im Milestone „Phase 3 – MVP“.

## Prüfungen in der CI

- **Repository Checks** ([ci.yml](../../.github/workflows/ci.yml)): Dokumentation mit [`scripts/check-docs.py`](../../scripts/check-docs.py), API-Vertrag mit Redocly, Formatfehler und Konfliktmarker.
- **App CI & Staging Deployment** ([app-ci.yml](../../.github/workflows/app-ci.yml)): Formatierung, Tests und Build. Bei Pull Requests laufen die Prüfungen der geänderten App-Teile. Auf main laufen alle Prüfungen inklusive Browser-Tests.

### Release-Test

Nach Review und Merge auf main läuft der vollständige Release-Test automatisch: Er baut das JAR einmal und prüft genau dieses JAR im Browser. Danach folgt die [Staging-Auslieferung](staging-release.md). **Production - Promote / Rollback** ([netcup-deploy.yml](../../.github/workflows/netcup-deploy.yml)) übernimmt die geprüfte Revision nur auf manuellen Auftrag. Der vollständige Test samt Staging-Deployment lässt sich auch von Hand starten. **Azure Release (Legacy)** bleibt vorbereitet, ist aber bei aktivem netcup-Staging gesperrt.

## Schutz für main aktivieren

Ohne aktives Ruleset kann jeder direkt auf `main` pushen und die Prüfungen umgehen. Aktivieren kann das nur ein Repository-Admin:

1. **Settings → Rules → Rulesets → New ruleset → Import a ruleset** öffnen und [main.json](../../.github/rulesets/main.json) importieren.
2. `main` als Ziel und **Repository checks** als erforderlichen Check bestätigen; als Quelle **GitHub Actions** wählen.
3. Aktiv speichern. Danach braucht jeder Merge eine Freigabe und grüne Checks; direkte Pushes, Force-Pushes und Löschen von `main` sind gesperrt.

Hosting und Release-Ablauf: [hosting.md](../hosting.md) und [ADR-0004](../adr/0004-ausfuehrbare-basis.md). Anleitung von GitHub: [Rulesets erstellen und importieren](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).
