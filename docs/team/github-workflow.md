# Zusammenarbeit auf GitHub

> [!NOTE]
> **Vorgehen seit 13.11.2026 (Vorschlag von Roger):** Solange nur Dokumentation entsteht (Phase 1 und 2), arbeitet das Team direkt auf `main`. Der folgende Ablauf mit Branch, Pull Request und Review sowie der Schutz für `main` gelten, sobald App-Code entsteht.

`main` enthält den gemeinsamen, geprüften Stand. Pro Aufgabe arbeitet eine Person auf einem kurzen Branch (z. B. `docs/phase-1-review`). Der Pull Request beschreibt Änderung und Prüfung und verweist bei Bedarf auf ein Issue, eine Story-ID oder einen ADR. Ein anderes Teammitglied prüft den PR. Nach grünem Check, Freigabe und geklärten Review-Kommentaren empfehlen wir **Squash and merge**. Anschließend kann der Branch gelöscht werden.

Das Backlog sind die [GitHub Issues](https://github.com/NeloBorcram/Jausi/issues): eine Issue je Must-Story im Milestone „Phase 3 – MVP“. Wer eine Story übernimmt, weist sich das Issue zu; der PR schließt es mit „Closes #…“.

## Schutz für main aktivieren

1. Prüfen, dass GitHub Actions den Job **Repository checks** auf `main` ausführt; ein erfolgreicher Lauf erleichtert die Auswahl des Checks in den Einstellungen.
2. Als Repository-Admin **Settings → Rules → Rulesets → New ruleset → Import a ruleset** öffnen und [main.json](../../.github/rulesets/main.json) importieren. Vor dem Speichern `main` als Ziel und **Repository checks** als erforderlichen Check bestätigen. Wenn GitHub die Auswahl anbietet, **GitHub Actions** als Quelle festlegen.
3. Das Ruleset aktiv speichern und beim nächsten PR prüfen: Eine Freigabe ist erforderlich, neue Änderungen machen alte Freigaben ungültig, offene Review-Kommentare und fehlgeschlagene Checks blockieren den Merge. Direkte Pushes, Force-Pushes und Löschen von `main` sind gesperrt. Die JSON-Datei allein aktiviert keinen Schutz.

Die [CI](../../.github/workflows/ci.yml) prüft Pull Requests nach `main`, Pushes auf `main` und manuelle Läufe. Sie prüft die Dokumentation mit [`scripts/check-docs.py`](../../scripts/check-docs.py), den API-Vertrag mit Redocly und die Änderungen auf von Git erkannte Formatfehler und Konfliktmarker. Sie braucht keine Cloud-Zugangsdaten. Build und Tests der App laufen getrennt in `App CI`.

Hosting und Release-Ablauf: [hosting.md](../hosting.md) und [ADR-0001](../adr/0001-infrastruktur-und-release.md).

- [GitHub: Rulesets erstellen und importieren](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)
