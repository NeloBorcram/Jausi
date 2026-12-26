# Projektanweisungen für Jausi

## Einstieg: nur relevanten Kontext lesen

- Prüfe Git-Stand, Ziel-Branch, Issue, Akzeptanzkriterien und offene Abhängigkeiten. Bei reinem Connector-Zugriff prüfe stattdessen den aktuellen Remote-Stand.
- Nutze den [Wegweiser für Entwicklungsaufgaben](docs/team/agent-workflow.md), um betroffene Quellen, Tests, Verträge und Skills zu finden. Lade nicht alle Dokumente oder ADRs pauschal.
- Lies [MVP](docs/mvp.md), [Anforderungen](docs/requirements.md) und [Kursvorgaben](docs/team/kursvorgaben.md) gezielt für die Aufgabe. Neue Kursphasen starten nur auf ausdrücklichen Auftrag; Moodle und die Kursvorgaben sind maßgeblich.
- Wiederkehrende Aufgaben haben portable Skills in `.agents/skills/`. Lies nur den passenden `SKILL.md`; der Wegweiser enthält die Auswahl.

## Zusammenarbeit und Freigaben

- Erstelle oder ändere Git-Commits nur auf ausdrücklichen Auftrag. Commit, Push, Merge und Deployment sind getrennte Aktionen; ein Auftrag gilt nicht dauerhaft.
- Jede Änderung läuft über Branch, PR und Review nach [GitHub-Ablauf](docs/team/github-workflow.md). Parallele Arbeit erfolgt in getrennten Worktrees; keine fremden Änderungen überschreiben. Manuel entscheidet über den Merge. Bei mehreren abhängigen PRs den nativen GitHub-Stack erstellen und Stack-URL sowie Mitgliedschaft prüfen; eine reine Base-Branch-Kette reicht nicht.
- PowerShell-Terminalbefehle zur direkten Eingabe müssen einzelne physische Zeilen sein und mit Windows PowerShell 5.1 kompatibel bleiben. Nicht vertrauliche Diagnoseausgaben anzeigen und in derselben Zeile in die Zwischenablage kopieren; bei interaktiver Authentifizierung nicht mitschneiden.
- Dokumentiere tatsächlichen AI-Einsatz, Prüfungen und offene Entscheidungen ehrlich. Keine erfundenen Teamfreigaben. Folge dem Protokollverfahren im [Wegweiser](docs/team/agent-workflow.md#ai-protokoll).
- Das Team besteht aus Manuela, Alex, Manuel und Roger. Verwende nur Vornamen. Teamfragen stehen ausschließlich in [teamfragen.md](docs/team/teamfragen.md) mit Nummer, Zuständigen und Frist.
- Umfang: realistischer Semesterprojekt-MVP für vier Personen. Mengenvergleich, automatische Verbrauchsbuchung, AI-Rezeptgenerierung und in MVP als später vorgemerkte Funktionen nicht ohne dokumentierte Scope-Änderung umsetzen oder wieder vorschlagen.
- Folgenreiche Architektur-, Infrastruktur- und Deploymententscheidungen vor der Umsetzung als ADR nach [Vorlage](docs/adr/adr-template.md) und [Übersicht](docs/adr/README.md) dokumentieren. Status erst nach tatsächlicher Teamfreigabe als angenommen markieren.

## Regeln für Code

- API nach [OpenAPI-Vertrag](api/openapi.yaml); bei Änderungen zuerst die Spezifikation im selben PR anpassen.
- Halte die [Architektur](docs/architecture.md) einfach: ein Programm, eine Datenbank, Framework-Anmeldung, keine weiteren Dienste ohne Anforderung. Beachte Modulgrenzen.
- Bestimme Konten aus der Sitzung, nie aus Anfragedaten. Autorisierung muss serverseitig gelten. Zugangsdaten, Tokens, persönliche E-Mail-Adressen und echte Personendaten gehören nicht in Code, Prompts oder Testdaten; verwende `data/test/`.
- Leite Tests zuerst aus Akzeptanzkriterien ab; Tests und Story-Code nicht im selben AI-Durchgang erzeugen. Tests nie ohne Begründung im PR löschen, schwächen oder überspringen.
- Nur tatsächlich verfügbare, gepflegte Pakete aus offiziellen Paketverzeichnissen hinzufügen; Name und Version prüfen und neue Abhängigkeiten begründen. Übernommenen Online-Code mit exakter Quell-URL kommentieren.
- Sprache nach [ADR-0006](docs/adr/0006-sprache-im-code-und-mehrsprachigkeit.md): Dokumentation Deutsch, Code, API, Datenbank und Kommentare Englisch, Begriffe nach Glossar. Oberflächentexte nur in `frontend/src/i18n/`; API liefert Codes.

## Dokumentation und Prüfung

- Pflichtdokumente dauerhaft aktuell halten: README, Anforderungen, MVP, AI-Einsatz und Personas. Betroffene Inhalte im selben Änderungssatz aktualisieren.
- Dokumentation kompakt, pro Thema eine Quelle. Beachte [Dokumentationsregeln](docs/team/agent-workflow.md#dokumentation); zusätzliche Projektdokumentation liegt in `docs/`.
- Vor dem Commit `python3 scripts/check-docs.py` ausführen und die betroffenen Prüfungen aus [testing.md](docs/testing.md) befolgen. Nicht ausgeführte Prüfungen nennen; lokaler Build oder grüne CI sind keine Live-Abnahme.
