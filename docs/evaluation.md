# Evaluation und Reflexion

> [!NOTE]
> **Kurzfassung:** AI beschleunigte klar umrissene, prüfbare Aufgaben spürbar, etwa die Matching-Funktion und das Grundgerüst.
> Bei Fakten, Konventionen, Randzuständen und Optik mussten wir selbst prüfen; dort entstanden unsere Problemfälle.
> Viele Fehler fielen erst beim Ausprobieren auf, die CI meldete vor allem veraltete Tests und Formatierung [Eindruck].
> Gemessen sind nur Repo- und CI-Zahlen; Zeit und Kosten sind Schätzungen oder Eindrücke.
> Das Projekt kam überhaupt zustande: Anforderungen, Frontend, Backend, Tests und Doku in wenigen Wochen, in sehr hohem Tempo. Dafür wäre sonst ein Team mit Requirements-, Frontend- und Backend-Wissen nötig gewesen, und die Specs sind durchgehend dokumentiert [Eindruck].
> Wir würden AI wieder einsetzen, aber nur dort, wo wir das Ergebnis beurteilen und prüfen können.
>
> Legende: **[gemessen]** aus Repo oder CI, **[Schätzung]** aus der Erinnerung, **[Eindruck]** subjektiv. Wir setzen sie nur, wo es zählt; ohne Zeichen ist der Satz im Repo belegt.

**Stand:** Die Erfahrungsberichte und die CI-Auswertung beziehen sich auf den 21./22.12.2026. Technische Ergänzungen vom 26./27.12.2026 sind als Nachtrag gekennzeichnet; sie ersetzen keine Bewertung durch das Team.

**Inhalt:** [1 Projektergebnis](#1-projektergebnis) · [2 Werkzeuge und Modelle](#2-werkzeuge-und-modelle) · [3 Fünf Interaktionen](#3-fünf-interaktionen) · [4 Erfolg und Problem](#4-erfolg-und-problem-im-vergleich) · [5 Zeit und Kosten](#5-zeit-und-kosten) · [6 Qualität und rote CI-Läufe](#6-qualität-und-rote-ci-läufe) · [7 Risiken und Grenzen](#7-risiken-und-grenzen) · [8 Mensch und AI](#8-mensch-und-ai) · [9 Lessons Learned](#9-lessons-learned) · [10 Reproduzierbarkeit und Grenzen](#10-reproduzierbarkeit-und-grenzen)

## 1 Projektergebnis

Zuerst das Ergebnis: geplanter MVP gegen erreichten Stand.

| Plan | Erreicht | Quelle |
| --- | --- | --- |
| Konto, Vorrat, Rezeptarchiv, Matching mit fehlenden Zutaten | umgesetzt und getestet | [mvp.md](mvp.md), [Rückverfolgbarkeit](testing.md#rückverfolgbarkeit) |
| Offline lesen | umgesetzt | US-30 |
| Suche (Should, nicht im MVP) | umgesetzt am 21.12. (#268); Unit-Tests, kein E2E, keine Zeitmessung | [testing.md](testing.md#rückverfolgbarkeit) |
| Hosting | auf Azure nicht erreicht (Kontingent 0); seit 22.12. auf einem netcup-VPS unter app.jausi.at | [hosting.md](hosting.md), #27 |
| Rechtstexte | echte Angaben, keine juristische Prüfung | #36 |
| Gerätetest auf dem Smartphone | informell auf einem Handy über das private Netz (Tailscale) ausprobiert, nicht protokolliert, keine Messwerte [Eindruck] | [geraetetest.md](team/geraetetest.md) |
| Mutation Testing (Prüfung, ob die Tests absichtlich eingebaute Fehler finden) | vorgesehen, in Phase 4 nicht verlangt, nicht durchgeführt | [testing.md](testing.md) |

Darüber hinaus entstanden Branding, Avatare, Portionen, Zubereitungszeit und eine Rückgängig-Funktion beim Löschen von Zutaten im Vorrat.

**Nachtrag 26.12.:** Dazu kamen freiwillige Vorlieben, Schnellauswahl und [56 zweisprachige Beispielgerichte mit zehn Variantenpaaren](https://github.com/NeloBorcram/Jausi/pull/574). Eine [private Docker-Installation](team/selbsthosting.md) ist vorbereitet; redaktionelle Prüfung, vollständige Installations- und Geräteabnahme bleiben offen.

## 2 Werkzeuge und Modelle

Einträge je Sitzung stehen im [AI-Protokoll](team/ai-protokoll.md).

| Phase | Werkzeuge und Modelle | Wofür |
| --- | --- | --- |
| Requirements | Codex; Claude Opus 5.5 und Sonnet 5.5 im Chat | Stories entwerfen, auf Lücken prüfen |
| Architektur | Claude Opus 5.5 mit Websuche; Codex für ADR-Vorlage und CI | Varianten, Risiken, Gegen-Audit, Hosting |
| Implementierung | Codex (Grundgerüst); Claude Code mit Sonnet 5.5, Opus 5.5, Haiku 5.5 | Funktionen, Tests, Refactoring, Skripte |
| Testing | Claude Code (Opus 5.5, Sonnet 5.5; Fable 5.2 als zweites Modell beim Audit) | Tests aus Akzeptanzkriterien, Review, Audit |
| Branding | Google Gemini | Logo und Figuren ([branding.md](branding.md)) |

## 3 Fünf Interaktionen

Fünf Fälle zeigen, wo AI half und wo nicht: vier problematische und ein Erfolgsfall. Wir haben die Interaktionen gewählt, die uns am meisten aufgefallen sind und am aussagekräftigsten waren. „Nicht erhalten“ heißt: Der Prompt ist nicht auffindbar; wir rekonstruieren ihn nicht.

| Nr | Phase | Fall | Ausgang | Kernaussage |
| --- | --- | --- | --- | --- |
| 1 | Architektur | Hosting-Empfehlung | Problem | falsche Fakten, ungeprüft übernommen |
| 2 | Implementierung | Matching in zwei Durchgängen | Erfolg | klare Aufgabe, klare Prüfung |
| 3 | Implementierung | Deutsche Bezeichner | Problem | unausgesprochene Regel fehlte |
| 4 | Testing | Falsche Navigation | Problem | grüne Tests übersahen einen Randzustand |
| 5 | Implementierung | Frontend-Design | Problem | Zusage ohne Einhaltung |

### Interaktion 1: Hosting-Empfehlung (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Phase 2: Die AI sollte Hosting-Angebote suchen und vergleichen. |
| Tool und Modell | Claude Opus 5.5 im Chat mit Websuche ([hosting.md](hosting.md#kritische-prüfung-der-ai-empfehlungen)). |
| Prompt | Sinngemäß „Hosting-Angebote für uns recherchieren“; Wortlaut nicht erhalten. |
| Result | Lange, optimistische Liste mit Preisen; sechs Aussagen widerlegt, eine erfunden („Nicht alle im Team haben eine Kreditkarte“). |
| Evaluation | Wie viele Aussagen wir prüften, haben wir nicht gezählt; „fast nichts stimmte“ ist ein Eindruck, belegt sind sechs. |
| Human Intervention | Ein „Sonderangebot“ ließ sich nicht finden; danach prüften wir alles selbst an den Quellen [Schätzung]. |
| Lessons Learned | Preise nur an der Quelle prüfen; im Kundenprojekt wäre ein falscher Preis ein vertragliches Risiko [Eindruck]. |

### Interaktion 2: Matching in zwei Durchgängen (Erfolgsfall)

| Feld | Inhalt |
| --- | --- |
| Context | Issue #25: Matching als reine Funktion, 13 Testfälle in `data/test/matching-cases.csv` (das Protokoll sprach von 15 Tests). |
| Tool und Modell | Claude Code; das Protokoll nennt kein Modell ([02.12.](team/ai-protokoll.md)). |
| Prompt | Nicht erhalten; die Vorgabe „Tests zuerst, Funktion danach“ steht im [Issue](https://github.com/NeloBorcram/Jausi/issues/25). |
| Result | Tests (`5c64d61`), 61 Sekunden später die Funktion (`be51323`); alle Tests im ersten Anlauf bestanden. |
| Evaluation | Klare, rein funktionale Aufgabe mit festem Vertrag; eine Einzelbeobachtung, kein Beleg für ein Verfahren. |
| Human Intervention | Wir ließen Tests und Code bewusst getrennt erzeugen und prüften vor dem Push (PR #28). |
| Lessons Learned | Bei klarer Anforderung und Prüfung kann sich die AI selbst testen [Eindruck]. |

### Interaktion 3: Deutsche Bezeichner im Code (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Erste Branches der Implementierung; Doku und API-Vertrag waren deutsch. |
| Tool und Modell | Claude und Codex ([ai-usage.md](ai-usage.md#phase-3--implementierung)); Umbenennen mit Claude Code. |
| Prompt | Die Sprache im Code war nicht festgelegt; Wortlaut nicht erhalten. |
| Result | Die AI übernahm deutsche Fachbegriffe (`berechneMatching`, `/api/vorrat`) und fragte nicht nach. |
| Evaluation | Aufgefallen erst am 02.12.2026 beim Lesen des Codes; spätes Umbenennen wäre aufwendig geworden [Eindruck]. |
| Human Intervention | Wir lasen den Code selbst; Entscheidung: Code englisch (Architekturentscheidung [ADR-0006](adr/0006-sprache-im-code-und-mehrsprachigkeit.md)), Umbenennung per PR #29. |
| Lessons Learned | Konventionen vorab festlegen und den erzeugten Code selbst lesen. |

### Interaktion 4: Falsche Navigation trotz grüner Tests (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Die AI erzeugte Tests, Reviews und ein Audit für Anmeldung und Navigation. |
| Tool und Modell | Claude Code (mit zweitem Modell beim Audit); UX-Review ebenfalls mit AI. |
| Prompt | Nicht erhalten. |
| Result | Alle Tests waren grün, und es gab keinen Befund. Trotzdem zeigte die App angemeldeten Personen die Links „Anmelden“ und „Konto anlegen“, zum Beispiel wenn das Handy keine Internetverbindung hatte. |
| Evaluation | Erst das UX-Review fand den Fehler, aber nur für zwei Fälle: ohne Verbindung und bei Serverfehlern. Ursache: Konnte die App nicht prüfen, ob jemand angemeldet ist, behandelte sie die Person als abgemeldet ([testing.md](testing.md#fehlerhafte-ai-ergebnisse)). |
| Human Intervention | Am 03.12.2026 fiel es uns beim Benutzen der App auf; der Zustand wurde korrigiert. |
| Lessons Learned | Grüne Tests beweisen keine richtige Oberfläche; Randzustände gehören in die Testfälle. |

### Interaktion 5: Frontend-Design der AI überlassen (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Wir wollten Entwurf und Umsetzung des Frontends der AI überlassen. |
| Tool und Modell | Claude (Opus 5.5, Sonnet 5.5): eine Sitzung für Mockups, eine für die Umsetzung. |
| Prompt | Der Auftrag stammt aus einem älteren Chat, der bei einer Migration verloren ging. |
| Result | Das erste Design gefiel nicht; abgenommene Mockups (#140–#144) wurden mehrfach nicht eingehalten (Avatar-Seite #174, nachgezogen in #224). |
| Evaluation | Aufgefallen bei der Demo-Vorschau [Schätzung]. Die AI sagte Treue zu und hielt sie nicht ein [Eindruck]. |
| Human Intervention | Wir verglichen von Hand und führten am 13.12. eine Mockup-Regel ein; das kostete Zeit [Eindruck]. |
| Lessons Learned | Abnahme am sichtbaren Vergleich statt an der Zusage; Entwurf und Umsetzung getrennt abnehmen. |

## 4 Erfolg und Problem im Vergleich

Der Erfolgsfall (Interaktion 2) hatte einen festen Vertrag, Testdaten und eine klare Prüfung; die Tests deckten die vorgegebenen Fälle ab.
In den vier Problemfällen fehlte genau das: Bei Fakten, unausgesprochenen Regeln, Randzuständen und Optik gab es keine automatische Prüfung, und wir fanden die Fehler selbst.
Je klarer Anforderung und Prüfung, desto besser die AI; der Vergleich stützt sich auf einen Erfolgsfall [Eindruck].
Im Ganzen überwiegt für uns der Erfolg: Ohne AI wäre das Projekt in dieser Zeit und mit diesem Umfang nicht zustande gekommen [Eindruck].

## 5 Zeit und Kosten

Arbeitszeit, Prompting und Prüfaufwand haben wir nicht erfasst; die Tabelle trennt Gemessenes von Schätzung und Eindruck.

| Art | Aussage |
| --- | --- |
| gemessen | 329 Commits auf `main` seit 14.10.2026, 195 gemergte PRs seit 23.11.2026 (Stand 21.12.) |
| Schätzung | Aufwand mit AI etwa 40 bis 50 Stunden |
| Eindruck | Ohne AI erst nach etwa einem halben Jahr oder gar nicht auf diesem Stand; hängt vom Können ab |
| Eindruck | Zeitgewinn bei Features, Design, Grafiken und beim Arbeiten vom Handy; Test-zuerst hätten wir sonst nicht betrieben |

**Versteckte Kosten:** Sie waren spürbar, ihr Umfang ist nicht gemessen [Eindruck].
- rote CI-Läufe (Abschnitt 6)
- 9 Fehlbefunde unter 27 Review-Funden, die geprüft werden mussten
- von Hand verglichene Mockups

**Kosten:** Es entstanden keine zusätzlichen Kosten über vorhandene Abos hinaus. Ein Abo für rund 20 EUR im Monat hätte nach unserem Eindruck genügt, die Gratis-Version wäre knapp gewesen; der Verbrauch ist nicht erfasst [Eindruck].

## 6 Qualität und rote CI-Läufe

Das [Review](ai-code-review.md) fand 27 Punkte (11 echt, 9 falsch, 7 irrelevant), keinen Logikfehler im Kernablauf, aber toten und doppelten Code (teils behoben in #184, der Rest als Issue #185).
Die Zahlen vom 21.12. (`main`) zeigen den Umfang der Tests und, über die CI, ihren Pflegeaufwand.

- **Frontend:** 910 Tests, Zeilenabdeckung 81,5 % [gemessen]
- **Backend:** 324 Tests [gemessen]
- **E2E** (Ende-zu-Ende-Tests im Browser)**:** 1050 Tests [gemessen]
- **Rote Läufe:** 66 von 1153 beider Workflows (5,7 %), „App CI“ allein 56 von 564 [gemessen, Bericht vom 21.12.]
- **„Rot“ heißt:** Ein Prüflauf der CI schlug fehl. 46 Läufe liefen auf Branches vor dem Merge, 20 auf `main`; dass jeder Fehler behoben wurde, ist nicht für alle belegt
- **Grüne Läufe:** Median etwa 7,5 Minuten [gemessen]
- **Wartbarkeit:** Specs, Entscheidungen und Tests sind durchgehend dokumentiert; ein Messwert fehlt [Eindruck]
- **Prompting- und Prüfaufwand:** nicht erfasst; das Prüfen kostete spürbar Zeit [Eindruck]
- **Testumfang:** Die hohe Testzahl erklärt die langen CI-Läufe [Eindruck]

```mermaid
pie showData title 66 rote CI-Läufe nach Ursache (Stand 21.12.)
    "Veralteter Test" : 17
    "Format, Lint, Build, Doku-Prüfung" : 17
    "Unklar, Test und Produkt angepasst" : 16
    "Echter Produktmangel (meist Layout)" : 7
    "Geplant rot (Test zuerst)" : 7
    "Infrastruktur" : 2
```

43 Läufe (65 %) hatten fehlgeschlagene E2E-Tests; „veraltet“ bei großzügiger Zählung bis etwa 42 % [Schätzung].

### Nachtrag 26.12.2026: aktuelle Testbelege

Die folgenden Ergebnisse gelten für `main` bei `72c5ad6`, nicht für den damaligen Abgabestand [gemessen].

| Prüfung | Ergebnis | Beleg |
| --- | --- | --- |
| Frontend | 1539 Tests, 81,24 % Zeilenabdeckung | [main-CI](https://github.com/NeloBorcram/Jausi/actions/runs/51992816694) |
| Backend | 869 Tests, keine Fehler oder übersprungenen Tests | derselbe Lauf |
| Browser | 24 Smoke-Tests an der gepackten App und 11 Tests mit API-Stubs | [Release-Lauf](https://github.com/NeloBorcram/Jausi/actions/runs/51993173742) |

Im Release-Lauf bestanden auch der N−1-Test gegen die angegebene Produktionsbaseline `9694378` sowie Deployment und öffentliche Staging-Prüfung. Die geschützte Staging-Prüfung wurde übersprungen; die vollständige Browser-Suite war nicht ausgewählt. Das belegt keine vollständige Release- oder Geräteabnahme. Die frühere Gesamtzahl von 1050 Browser-Tests und die heutigen 24 Smoke-Tests haben unterschiedlichen Umfang; daraus lässt sich keine Qualitätsänderung ableiten.

**Nachtrag 27.12.:** Der [PR-Prüflauf zu v0.3.3](https://github.com/NeloBorcram/Jausi/actions/runs/52022302691) weist 1570 Frontend-Tests (80,54 % Zeilenabdeckung), 895 Backend-Tests ohne Fehler oder übersprungene Tests sowie bestandene Browser-Fixtures aus [gemessen]. Er belegt keine Live-Rollenvergabe, Mailzustellung, Geräteabnahme oder Auslieferung.

### Nachtrag 27.12.2026: v0.5.0

Die [main-CI](https://github.com/NeloBorcram/Jausi/actions/runs/52031387559) und der [Staging-Release](https://github.com/NeloBorcram/Jausi/actions/runs/52031463788) prüfen dieselbe Revision `7c9ebe324b0d97812a205af5d417608d3b6db29a` [gemessen].

| Prüfung | Ergebnis |
| --- | --- |
| Frontend | 1678 Tests in 154 Dateien; 83,01 % Zeilenabdeckung |
| Backend | 925 Tests; keine Fehler oder übersprungenen Tests; JaCoCo-Prüfungen bestanden |
| Browser-Fixtures mit API-Stubs | 15 Tests, darunter Einkaufs-/Kochfluss im Handyformat |
| Release-Smoke an der gepackten App | 24 Tests bestanden |
| N−1, Deployment und öffentliche Staging-Prüfung | bestanden; Kompatibilitätsbaseline `09b3ca5` |
| Lint | 176 Warnungen, keine Fehler |

Die Warnungen sind gegenüber der [main-CI vom 26.12.](https://github.com/NeloBorcram/Jausi/actions/runs/51945632600) mit 77 gestiegen. Die vollständige Browser-Suite war nicht ausgewählt; die geschützte Staging-Prüfung wurde übersprungen. Geräteabnahme, tatsächliche Mailzustellung und Wiederherstellung bleiben gesonderte Nachweise. Dieser Lauf belegt keine Produktionsauslieferung oder neue Teamfreigabe. Die historischen Zahlen und persönlichen Einschätzungen oben bleiben unverändert.

## 7 Risiken und Grenzen

Fünf Risiken halten wir für die wichtigsten:

1. **Stille Fehler, die kein Test findet** (Interaktionen 3 und 4).
2. **Zusagen ohne Ergebnis** (Interaktion 5; ähnlich beim Logo): Das Logo verschob sich trotz Issue #243 noch nach #256; erst #269 behob es.
3. **Verstehen geht verloren, wenn man nur promptet:** Ohne eigenes Lesen wäre die deutsche Benennung nicht aufgefallen [Eindruck].
4. **Veraltetes oder erfundenes Wissen** (Interaktion 1).
5. **Eingeschränkte Unabhängigkeit des Reviews**, weil dasselbe Modell am Code mitarbeitete ([ai-code-review.md](ai-code-review.md#methode)).

Außerdem ging bei mehreren Fehlern in einer Nachricht einer unter [Eindruck].

### Drei Beispiele aus der Abgabewoche (21.12.): AI-Angaben nicht ungeprüft übernehmen

- `testing.md` führte die Suche (US-07) als „nicht umgesetzt“, ein AI-Entwurf übernahm das; sie existiert. Der Abgleich ergab sieben falsche oder veraltete Stellen (#278).
- Verschiedene AI-Sitzungen beantworteten unterschiedlich, wann der Abmelde-Hinweis erscheint; geklärt haben es der Code (`LoginPage.vue`) und ein Browser-Test.
- Beim Entwurf der Kosten ergänzte die AI eine Kostenobergrenze von etwa 180 EUR, obwohl keine zusätzlichen Kosten entstanden waren; wir strichen sie.

### Drei Beispiele aus dem Test am Handy (22.12.): Design und Funktion passen nicht zusammen

- **Doppelt gebaut:** Das Feld für die Zubereitung sah beim Anlegen anders aus als beim Bearbeiten (keine Schrittnummern, anderer Hinweis). Die AI hatte es zweimal umgesetzt, statt eine Komponente wiederzuverwenden.
- **Gleich, wo es verschieden sein müsste:** Vorrat und Rezepte bekamen dieselbe Leiste mit Plus. Bei den Rezepten öffnet es das Anlegen; im Vorrat tat es bei leerem Feld nichts.
- **Meldung im Suchfeld:** „… hinzugefügt“ erschien mitten im Suchfeld, weil eine Stilregel nicht griff. Die Tests prüften nur, ob die Meldung da ist, nicht wo.

Alle drei fand ein Mensch beim Benutzen, kein Test. Die AI setzt einzelne Ansichten um, achtet aber wenig auf das Zusammenspiel [Eindruck].

Fehler dieser Art konnten wir nur bemerken, weil wir das Produkt kennen; bei Sicherheit, Verträgen oder Zahlen für Kunden wären die Folgen größer [Eindruck].

## 8 Mensch und AI

Bewertung und Reflexion in diesem Dokument stammen von uns; die AI half nur beim Strukturieren und Formulieren.

Beim technischen Nachtrag vom 26.12. half AI zusätzlich beim Abgleich mit Repository und CI-Protokollen. Neue persönliche Einschätzungen oder Teamfreigaben wurden dabei nicht ergänzt.

**Intensität der AI-Nutzung:** Der Code in `main` wurde nahezu vollständig von AI erzeugt (Vibe-Coding); von Hand geschriebener Code ist minimal bis nicht vorhanden [Schätzung]. Für Roger gilt: Am Anfang entstanden noch kleinere Frontend-Anpassungen von Hand, dann blieben die Hände bewusst weg, um zu testen, was mit AI möglich ist (der Kurs heißt Principles of AI-based Software Engineering). Die Rohfassungen mancher Dokumente, etwa in Phase 1, schrieb das Team selbst. Wir lasen den Code aber immer wieder und entschieden, prüften und korrigierten gezielt (Interaktionen 3 und 4). Teile der Hosting-Konfiguration entstanden von Hand auf einem separaten Branch und sind nicht in `main`.

Daraus folgt, wer was übernimmt.

| AI unterstützt gut | Mensch nötig |
| --- | --- |
| Vergessenes bedenken: Reviews, Audit, Konsistenzprüfung per Skript | Anforderungen klären, priorisieren, Randfälle durchdenken |
| Tests aus Akzeptanzkriterien | Abläufe verstehen, Abnahme am echten Ergebnis |
| Gerüste und klar beschriebene Aufgaben | Konventionen festlegen (Sprache, Stack) |
| Dokumentation, Grafiken, Branding [Eindruck] | Preise und Fakten prüfen; Entscheidungen mit Teamkontext |

AI ist sinnvoll, wenn Aufgabe und Prüfung klar sind und wir das Ergebnis beurteilen können. Sie ist es nicht, wenn wir den Gegenstand nicht verstehen oder nur der Zusage der AI folgen würden. Ob der Code auch wartbar ist, wird sich erst später richtig zeigen. Refactoring muss auch bei AI-Code regelmäßig durchgeführt werden, besonders um Duplikationen und Inkonsistenzen zu beheben und nicht benötigten Code zu löschen, damit die Wartbarkeit gewährleistet ist.

## 9 Lessons Learned

1. **Prüfen setzt Sachkenntnis voraus.** Wir fanden die Fehler nur, weil wir das Produkt kennen (Interaktionen 3 und 4, Beispiele vom 21.12.). Künftig nehmen nur Personen AI-Ergebnisse ab, die den Gegenstand verstehen.
2. **Die Qualität der Tests ist die Qualität der Anforderungen.** Klare Anforderungen ließen die AI sich selbst testen (Interaktion 2); was nicht gefordert war, blieb trotz grüner Tests fehlerhaft (Interaktion 4). Künftig investieren wir früher in Requirements und Randfälle; das hätte es deutlich beschleunigt [Eindruck].
3. **Konventionen vorab festlegen.** Die deutsche Benennung entstand, weil die Sprache fehlte (Interaktion 3). Sprache, Stack und Struktur kommen künftig in Auftrag, Projektregeln oder ADR.
4. **Abnahme am sichtbaren Ergebnis.** Die Mockups wurden zugesagt, aber nicht eingehalten (Interaktion 5). Wir legen Bild neben Bild und begründen jede Abweichung.
5. **Fakten an der Quelle prüfen.** Die Hosting-Liste enthielt widerlegte und erfundene Angaben (Interaktion 1). Preise, Verfügbarkeit und Verträge prüfen wir nur an Originalquellen.
6. **Testumfang gezielt wählen.** Viele rote Läufe waren Pflege veralteter Tests (Abschnitt 6), und viele Fehler fanden wir erst beim Ausprobieren. Künftig testen wir pro Änderung die betroffenen Komponenten und Schnittstellen statt alles bei jedem Lauf [Eindruck]. Seit dem 26.12. ist diese Auswahl in der [CI](testing.md#qualitäts-gates-in-der-ci) umgesetzt; vollständige Browser-Tests bleiben auf Auftrag möglich.
7. **Fehler einzeln melden.** Bei mehreren Fehlern in einer Nachricht ging einer unter (Abschnitt 7). Künftig gilt ein Fehler pro Meldung, mit Rückbestätigung.

## 10 Reproduzierbarkeit und Grenzen

- **Regeln und Befehle:** AI-Code folgt `AGENTS.md`, wiederkehrende Prompts liegen in `.agents/skills/`, Testbefehle in [testing.md](testing.md#tests-ausführen).
- **Prompts:** Die der Interaktionen 1 bis 5 sind nicht erhalten oder nur sinngemäß bekannt; künftig sichern wir Aufträge und Chats.
- **Zeit und Kosten** sind Schätzungen oder Eindrücke.
- **Testzahlen vom 21.12.:** aus [CI-Lauf 50830516034](https://github.com/NeloBorcram/Jausi/actions/runs/50830516034) auf `main`; neuere Zahlen mit eigenen Belegen im Nachtrag in Abschnitt 6.
- **CI-Zahlen:** Stand 21.12.2026, nur lesend per GitHub-API abgefragt; der Median stammt aus den letzten 40 grünen Läufen.
- **Einordnung der roten Läufe:** nur nach dem nächsten Commit. Unzuverlässige Tests, die manchmal ohne Änderung scheitern, und Laufzeiten sind nicht ausgewertet.
