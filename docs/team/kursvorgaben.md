# Kursvorgaben

**Kurzfassung:** Abgaben und prüfbare Mindestanforderungen der Phasen 1 bis 5 sowie der Projektstand je Phase.
Maßgeblich bleibt die Aufgabenstellung in Moodle.
Termine laut Kursplan; Phase 4 laut Roger.

| Phase | Termin laut Kursplan | Vorgaben hier erfasst | Stand im Projekt |
| --- | --- | --- | --- |
| [1 – Project Definition & Requirements](#phase-1--project-definition--requirements) | 14.10.2026 | ✅ am 13.11.2026 | abgeschlossen, vom Team bestätigt |
| [2 – Architecture & Design](#phase-2--architecture--design) | 09.11.2026 | ✅ am 13.11.2026 | Deliverables vorhanden; Teamentscheidungen am 02.12.2026 getroffen (ADR-0002 bis ADR-0005) |
| [3 – AI-assisted/driven Implementation](#phase-3--ai-assisteddriven-implementation) | 23.11.2026 | ✅ am 23.11.2026, am 02.12.2026 mit Moodle abgeglichen | alle Must-Stories gemergt; offen: echte Angaben in den Rechtstexten ([#36](https://github.com/NeloBorcram/Jausi/issues/36)), Azure-Deployment ([#27](https://github.com/NeloBorcram/Jausi/issues/27)) |
| [4 – Quality Assurance & Testing](#phase-4--quality-assurance--testing) | 21.12.2026 | ✅ 11.12.2026 (Roger), mit Moodle abgeglichen | Tests und Review dokumentiert; Gerätetest und Mutation Testing nicht verlangt, nicht protokolliert durchgeführt |
| [5 – Evaluation & Reflection](#phase-5--evaluation--reflection) | 21.12.2026 | ✅ mit Moodle abgeglichen | [docs/evaluation.md](../evaluation.md) liegt in `main` (#279); Bewertung durch das Team offen |

## Beurteilung

Laut LV-Info in CIS, eingetragen am 03.12.2026; gilt für alle Abgaben:

- Abgabe vollständig und richtig nach Aufgabenstellung, Dokumentationsvorgaben erfüllt.
- Onlinequellen sind erlaubt, übernommener Code nennt aber die exakte URL als Kommentar ([AGENTS.md](../../AGENTS.md)).
- Die Abgabe zeigt Verständnis des Entwicklungsprozesses.
- Pünktlich laut Moodle-Termin; verspätete Abgabe ergibt 0 %.
- Teilnahme am Code-Interview: Code verstehen, neuralgische Punkte finden und erklären. Ohne Präsentation 0 %.
- Plagiat ergibt 0 % für alle Gruppenmitglieder.
- Jedes Teammitglied trägt gleich viel bei.

Jede Phase wird in Moodle eigens abgegeben. AI-Einsatz im Team protokolliert [ai-protokoll.md](ai-protokoll.md).

## Phase 1 – Project Definition & Requirements

| Datei/Abgabe | verlangt | wo im Repo / Stand |
| --- | --- | --- |
| `README.md` | Idee, Problem, Zielgruppe, Projektziel | [README](../../README.md) |
| `docs/requirements.md` | User Stories, FR und NFR, Priorisierung, Akzeptanzkriterien | [requirements.md](../requirements.md) |
| `docs/mvp.md` | MVP-Scope, enthaltene und ausgeschlossene Funktionen | [mvp.md](../mvp.md) |
| `docs/ai-usage.md` | AI-Einsatz, Prompts, Ergebnisse, kritische Bewertung | [ai-usage.md](../ai-usage.md) |
| Team-Zusatz | Personas | [personas.md](../personas.md) |

- Mind. 8–10 überprüfbare User Stories, priorisiert nach Must/Should/Could.
- Akzeptanzkriterien für jede Must-Story; mind. drei relevante NFRs.
- MVP von Erweiterungen getrennt, mit mind. einem demonstrierbaren Anwendungsfall.
- AI mind. zweimal unterschiedlich eingesetzt und kritisch bewertet.
- Definition of Done: Ein Fremder versteht Problem, Zielgruppe, MVP und Anforderungen ohne Rückfragen.

## Phase 2 – Architecture & Design

| Datei/Abgabe | verlangt | wo im Repo / Stand |
| --- | --- | --- |
| `docs/architecture.md` | Überblick, Variantenvergleich, Technologieentscheidungen | [architecture.md](../architecture.md) |
| `docs/hosting.md` | Hosting-Möglichkeiten mit Kostenvergleich | Entwurf in [hosting.md](../hosting.md); Azure-Quote offen (T7) |
| `docs/adr/` | mind. zwei ADRs | [ADR-Übersicht](../adr/README.md); Entscheidungen in [teamfragen.md](teamfragen.md#entschieden) |
| Architekturdiagramm | Komponenten und Beziehungen, z. B. C4 | C4-Containersicht in [architecture.md](../architecture.md#komponenten-und-verantwortlichkeiten) |
| Datenmodell | zentrale Entitäten und Beziehungen | [datenmodell.md](../datenmodell.md) |
| API-Design | Schnittstellen, Endpunkte, Datenformate | [api.md](../api.md) und [openapi.yaml](../../api/openapi.yaml) |

- Mind. zwei Architekturvarianten verglichen; Technologien nach Anforderungen gewählt.
- Diagramm, Datenmodell und API-Design passen zusammen und zu Phase 1.
- Mind. eine AI-Empfehlung kritisch hinterfragt und dokumentiert.
- Definition of Done: Architektur dokumentiert und begründet, konkret genug für den Start der Implementierung; das Team kann sie erklären.

## Phase 3 – AI-assisted/driven Implementation

| Datei/Abgabe | verlangt | wo im Repo / Stand |
| --- | --- | --- |
| Quellcode | im Repository, ausführbares MVP | MVP mit allen Must-Stories, lokal lauffähig |
| `README.md` | Installation, Konfiguration, Start | [README](../../README.md) |
| `docs/implementation.md` | Überblick, technische Entscheidungen | [implementation.md](../implementation.md) |
| `docs/ai-usage.md` | ausgewählte AI-Beiträge | [ai-usage.md](../ai-usage.md) |

- Zentrale Must-Funktionen umgesetzt und demonstrierbar.
- Mind. drei unterschiedliche AI-Anwendungsfälle, z. B. generieren, Fehler beheben, refaktorieren.
- Mind. eine komplexere Funktion iterativ mit AI entwickelt.
- Mind. ein korrigierter AI-Vorschlag mit Unterschied zur finalen Umsetzung.
- Architekturabweichungen dokumentiert; keine Zugangsdaten im Quellcode.
- Eingabevalidierung, Fehlerbehandlung, keine bekannten kritischen Sicherheitsprobleme.
- Definition of Done: MVP mit wesentlichen Must-Anforderungen läuft, Start ist dokumentiert, das Team kann den Code erklären.

Systematische Tests verlangt der Kurs erst in Phase 4; AGENTS.md gilt trotzdem.

## Phase 4 – Quality Assurance & Testing

| Datei/Abgabe | verlangt | wo im Repo / Stand |
| --- | --- | --- |
| Automatisierte Tests | Unit-Tests, mind. zwei Integrationstests | [testing.md](../testing.md) |
| `docs/testing.md` | Teststrategie, Umfang, Werkzeuge, Ergebnisse, Metriken, Bug Fixes | [testing.md](../testing.md) |
| Review-Ergebnisse | systematischer AI-Code-Review mit Bewertung | [ai-code-review.md](../ai-code-review.md) |

- Tests rückführbar auf Akzeptanzkriterien; Erfolgs-, Fehler- und Grenzfälle; mind. ein MVP-Anwendungsfall komplett.
- AI erzeugt Testfälle (auch für Randfälle) und Review; Independent Validation: AI-Tests dürfen falsche Annahmen des AI-Codes nicht wiederholen; aussagekräftige Assertions; mind. ein falsches oder unvollständiges AI-Ergebnis mit Ursachenanalyse.
- Fehler im Code korrigieren statt Tests anpassen; Tests nicht an einen Rechner gebunden.
- Review prüft Bugs, Fehlerbehandlung, Validierung, Sicherheit, Wartbarkeit, Komplexität und Duplikate.
- Testabdeckung oder andere Metriken ausgewertet, nicht mit Qualität gleichgesetzt; Tests reproduzierbar.
- Definition of Done: kritische Fehler behoben und ihre Ursachen dokumentiert; das Team kann erklären, warum die Tests geeignet sind.

## Phase 5 – Evaluation & Reflection

Ziel: Mehrwert und Grenzen von AI im Software Engineering beurteilen.

| Abgabe | verlangt | wo im Repo / Stand |
| --- | --- | --- |
| `docs/evaluation.md` | Tools und Modelle je Phase, mind. drei Interaktionen, Vergleich, Zeit und Qualität, Risiken, Lessons Learned | [evaluation.md](../evaluation.md) |
| Präsentation, Live-Demo | Umfang mit Anforderungen vergleichen | Demo-Ablauf in [mvp.md](../mvp.md) |

- Je Interaktion: Context, Tool und Modell, Prompt, Result, Evaluation, Human Intervention, Lessons Learned; mind. eine problematische; Auswahl begründet.
- Alle Phasen bewertet: Zeit und Produktivität, Qualität, Wartbarkeit, Review- und Nachbearbeitungsaufwand, Kosten.
- Geplanter und erreichter MVP-Umfang verglichen.
- Belege und Messwerte; Subjektives von Gemessenem getrennt; Zeitersparnis begründet, Schätzungen gekennzeichnet; versteckte Kosten genannt.
- Keine reine Erfolgsgeschichte; die Bewertung kommt von den Studierenden, AI-Selbsteinschätzung wird nicht ungeprüft übernommen.
- Definition of Done: Live-Demo und Präsentation gehalten; das Team kann erklären, wann AI sinnvoll ist und wann nicht.
