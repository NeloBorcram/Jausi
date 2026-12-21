# Evaluation und Reflexion

**Kurzfassung:** AI beschleunigte klar umrissene, prüfbare Aufgaben spürbar, etwa die Matching-Funktion und das Grundgerüst.
Bei Fakten, Konventionen, Randzuständen und Optik mussten wir selbst prüfen; dort entstanden unsere Problemfälle.
Die Automatik fand im Verhältnis wenige Fehler, die ein Mensch beim Ausprobieren sofort sah [Eindruck].
Gemessen sind nur Repo- und CI-Zahlen; Zeit und Kosten sind Schätzungen oder Eindrücke.
Wir würden AI wieder einsetzen, aber nur dort, wo wir das Ergebnis beurteilen und prüfen können.

Kennzeichnung: **[gemessen]** aus Repo oder CI, **[belegt]** mit Quelle im Repo, **[Schätzung]** aus der Erinnerung, **[Eindruck]** subjektiv.

**Inhalt:** 1 Werkzeuge und Modelle · 2 Fünf Interaktionen · 3 Erfolg und Problem im Vergleich · 4 Zeit, Produktivität, Qualität · 5 Risiken, Mensch und AI · 6 MVP geplant und erreicht · 7 Lessons Learned · 8 Reproduzierbarkeit und Grenzen

## 1 Werkzeuge und Modelle

| Phase | Werkzeuge und Modelle | Wofür |
| --- | --- | --- |
| Requirements | Codex; Claude Opus 5.5 und Sonnet 5.5 im Chat | Stories entwerfen, auf Lücken prüfen |
| Architektur | Claude Opus 5.5 mit Websuche; Codex für ADR-Vorlage und CI | Varianten, Risiken, Gegen-Audit, Hosting |
| Implementierung | Codex (Grundgerüst); Claude Code mit Sonnet 5.5, Opus 5.5, Haiku 5.5 | Funktionen, Tests, Refactoring, Skripte |
| Testing | Claude Code (Opus 5.5, Sonnet 5.5; Fable 5.2 als zweites Modell beim Audit) | Tests aus Akzeptanzkriterien, Review, Audit |
| Branding | Google Gemini | Logo und Figuren ([branding.md](branding.md)) |

Quellen: [ai-usage.md](ai-usage.md), [AI-Protokoll](team/ai-protokoll.md).

## 2 Fünf Interaktionen

Auswahl: vier problematische Fälle und ein Erfolgsfall zum Vergleich, verteilt auf Architektur (1), Implementierung (2, 3, 5) und Testing (4); keiner aus den Anforderungen.
„Nicht erhalten“ heißt: Der Prompt ist nicht mehr auffindbar; wir rekonstruieren ihn nicht.

### Interaktion 1: Hosting-Empfehlung (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Phase 2: Die AI sollte Hosting-Angebote suchen und vergleichen. |
| Tool und Modell | Claude Opus 5.5 im Chat mit Websuche ([hosting.md](hosting.md#kritische-prüfung-der-ai-empfehlungen)). |
| Prompt | Sinngemäß „Hosting-Angebote für uns recherchieren“; Wortlaut nicht erhalten. |
| Result | Lange, überwiegend optimistische Liste mit Preisen. Sechs Aussagen widerlegt, eine erfunden („Nicht alle im Team haben eine Kreditkarte“) [belegt]. |
| Evaluation | Wie viele Aussagen wir insgesamt prüften, haben wir nicht gezählt: „fast nichts stimmte“ ist ein Eindruck, belegt sind sechs. Die Liste war umfangreicher als nötig [Eindruck]. |
| Human Intervention | Beim Einrichten ließ sich ein „Sonderangebot“ nicht finden [Erinnerung]; danach prüften wir alles selbst auf Anbieterseiten und Preisrechnern. Aufwand nicht gemessen [Eindruck: spürbar]. |
| Lessons Learned | Preise und Verfügbarkeit nur an der Quelle prüfen; die AI soll Links liefern. Im Kundenprojekt wäre ein falscher Preis ein wirtschaftliches und vertragliches Risiko [Einschätzung]. |

### Interaktion 2: Matching in zwei Durchgängen (Erfolgsfall)

| Feld | Inhalt |
| --- | --- |
| Context | Issue #25: Matching als reine Funktion (NFR-05), Vertrag in [api.md](api.md), 13 Fälle in `data/test/matching-cases.csv`. |
| Tool und Modell | Claude Code; das Protokoll nennt kein Modell ([02.12.](team/ai-protokoll.md)). |
| Prompt | Nicht erhalten; belegt ist die Vorgabe im [Issue](https://github.com/NeloBorcram/Jausi/issues/25): Tests zuerst, Funktion danach. |
| Result | Tests `5c64d61`, Funktion `be51323` 61 Sekunden später [belegt]; sie bestand laut [ai-usage.md](ai-usage.md#phase-3--implementierung) alle Tests im ersten Anlauf. Einziger Fehler: CSV-Lesen mit Node `fs` (Typprüfung). Gemergt in #28. |
| Evaluation | Heute 16 Tests: 13 Fälle, 1 Zählprüfung, 2 Randfälle [gemessen]. Klare, rein funktionale Aufgabe mit festem Vertrag und Testdaten. Einzelbeobachtung, kein Beleg für ein Verfahren; 61 Sekunden belegen die Reihenfolge, nicht getrennte Sitzungen. |
| Human Intervention | Wir ließen Tests und Code bewusst getrennt erzeugen und prüften vor dem Push; das Review folgte im PR. |
| Lessons Learned | Wo Anforderung und Prüfung klar sind, arbeitet die AI stark und kann sich selbst testen [Eindruck]. |

### Interaktion 3: Deutsche Bezeichner im Code (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Erste Branches der Phase 3; Doku und API-Vertrag waren deutsch ([ADR-0006](adr/0006-sprache-im-code-und-mehrsprachigkeit.md)). |
| Tool und Modell | Claude und Codex ([ai-usage.md](ai-usage.md#phase-3--implementierung)); Umbenennen mit Claude Code. |
| Prompt | Sprache im Code nicht festgelegt; Wortlaut nicht erhalten. |
| Result | Die AI übernahm die deutschen Fachbegriffe (`berechneMatching`, `/api/vorrat`, deutsche Pakete) und fragte nicht nach [belegt]. Vermutlich folgte sie dem deutschen Kontext [Vermutung]. |
| Evaluation | Aufgefallen erst am 02.12.2026, als wir den Code lasen [belegt]. Spätes Umbenennen wäre aufwendig geworden [Einschätzung]; dass die AI ohne Rückfrage deutsch benannte, überraschte uns [Eindruck]. |
| Human Intervention | Wir lasen den Code, weil wir der AI nicht blind vertrauen; über Prompts allein wäre es nicht aufgefallen. Entscheidung: Code englisch, Oberfläche mehrsprachig; Umbenennung vor dem Merge (PR #29), abgesichert durch die Matching-Tests [belegt]. |
| Lessons Learned | Konventionen vorab in Auftrag, Projektregeln oder ADR festlegen und den erzeugten Code selbst lesen. |

### Interaktion 4: Falsche Navigation trotz grüner Tests (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Die AI erzeugte Tests, Reviews und ein Audit für Anmeldung und Navigation. |
| Tool und Modell | Claude Code (Tests, Reviews, Audit mit zweitem Modell); UX-Review ebenfalls mit AI. |
| Prompt | Nicht erhalten. |
| Result | Alle Tests grün, Reviews und Audit ohne Befund; Angemeldete sahen trotzdem „Anmelden“ und „Konto anlegen“, etwa offline [belegt]. |
| Evaluation | Erst das UX-Review nannte es als einen von 20 Befunden, nur für offline und Serverfehler. Ursache: Der Zustand „unbekannt“ galt als abgemeldet ([testing.md](testing.md#fehlerhafte-ai-ergebnisse)). |
| Human Intervention | Am 03.12.2026 fiel uns beim Benutzen auf, dass „Konto anlegen“ für Angemeldete keinen Sinn ergibt; danach wurde der Zustand korrigiert. |
| Lessons Learned | Grüne Tests beweisen keine richtige Oberfläche; ein Mensch klickt die App durch, besonders in Randzuständen, und Randzustände gehören in die Testfälle. |

### Interaktion 5: Frontend-Design der AI überlassen (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Wir wollten Entwurf und Umsetzung des Frontends möglichst ganz der AI überlassen. |
| Tool und Modell | Claude (Opus 5.5, Sonnet 5.5) in Claude Code und Chat; eine Sitzung erzeugte Mockups, eine andere setzte sie um. |
| Prompt | Der Auftrag stammt aus einem älteren Chat, der bei einer Migration verloren ging; nicht erhalten. |
| Result | Das erste Design gefiel nicht; die danach abgenommenen Mockups (PRs #140–#144) wurden mehrfach nicht eingehalten, z. B. die Avatar-Seite (#174, nachgezogen in #224). |
| Evaluation | Aufgefallen beim Zeigen einer Demo-Vorschau neben den Mockup-Bildern [Erinnerung]. Die AI sagte Mockup-Treue zu und hielt sie nicht ein [Eindruck]; unsere Tests prüften keine Optik. |
| Human Intervention | Wir griffen mehrfach ein und verglichen von Hand; das kostete Zeit [Eindruck, nicht gemessen]. Danach feste Regel (13.12.): Bilder bei 360 und 320 px, Abweichungen begründet, zweite AI-Sitzung prüft. Ob das Problem damit ganz gelöst ist, ist nicht belegt. |
| Lessons Learned | Abnahme am sichtbaren Vergleich statt an der Zusage; Entwurf und Umsetzung getrennt abnehmen. |

## 3 Erfolg und Problem im Vergleich

| | Interaktion 2 (Erfolg) | 1 Hosting | 3 Bezeichner | 4 Navigation | 5 Design |
| --- | --- | --- | --- | --- | --- |
| Aufgabentyp | klar umrissen, funktional | Fakten | unausgesprochene Regel | Randzustände | Geschmack |
| Automatisch prüfbar | ja (CSV-Tests) | nein | nein | nein, nicht formuliert | nein |
| Vorgabe vorab | Vertrag, Testdaten, Ablauf | keine Quellenvorgabe | Sprache fehlte | Randzustand fehlte | Mockup zugesagt |
| Aufwand der Korrektur | eine Typkorrektur | alles neu prüfen | mehrere Module | ein Zustand | mehrere Runden |
| Fehler gefunden von | Test | uns | uns | uns | uns |

Der Vergleich stützt sich auf einen Erfolgsfall. Je klarer Anforderung und Prüfung, desto besser die AI; was nicht gefordert war, blieb trotz grüner Tests fehlerhaft [Eindruck].

## 4 Zeit, Produktivität, Qualität

| Art | Aussage | Quelle |
| --- | --- | --- |
| gemessen | 325 Commits auf `main` in 68 Tagen, 191 gemergte PRs (23.11. bis 21.12.) | Git, GitHub |
| gemessen | 66 rote von 1153 CI-Läufen beider Workflows (5,7 %); „App CI“ allein 56 von 564 (frühere Angabe 55 von 418: ältere Abfrage nur dieses Workflows) | GitHub Actions, Stand 21.12. |
| gemessen | Median eines grünen Laufs 7,4 Minuten (letzte 40, nicht neu gemessen) | GitHub Actions |
| gemessen | Lauf auf `main` am 21.12. (`3c0f848`): 910 Frontend-, 324 Backend-, 1050 E2E-Tests; Frontend-Zeilenabdeckung 81,5 % | CI-Log |
| gemessen | 27 Review-Funde: 11 echt, 9 falsch, 7 irrelevant | [ai-code-review.md](ai-code-review.md) |
| Schätzung | Aufwand etwa 40 bis 50 Stunden: drei bis sechs Wochenenden, meist zwei Sitzungen zu je vier Stunden | Erinnerung |
| Eindruck | Ohne AI erst nach etwa einem halben Jahr oder gar nicht auf diesem Stand; hängt vom Können ab, nicht messbar | – |
| Eindruck | Zeitgewinn bei Features, Design, Maskottchen und Grafiken sowie beim Arbeiten vom Handy; Test-zuerst im jetzigen Umfang hätten wir sonst nicht betrieben | – |

Ältere Zahlen (11.12.: 585/274/431) stehen in [testing.md](testing.md#messwerte); wie sie gezählt wurden, ist ungeklärt. Prompting- und Prüfaufwand haben wir nicht erfasst.

**Rote CI-Läufe nach Ursache.** „Rot“ heißt: Ein Prüflauf der CI schlug fehl. 46 der 66 Läufe liefen auf Branches vor dem Merge, 20 auf `main`; dass jeder Fehler behoben wurde, ist nicht für alle belegt. Die Einordnung stützt sich nur auf den nächsten Commit.

```mermaid
pie showData title 66 rote CI-Läufe nach Ursache (Stand 21.12.)
    "Veralteter Test" : 17
    "Format, Lint, Build, Doku-Prüfung" : 17
    "Unklar, Test und Produkt angepasst" : 16
    "Echter Produktmangel (meist Layout)" : 7
    "Geplant rot (Test zuerst)" : 7
    "Infrastruktur" : 2
```

43 Läufe (65 %) hatten fehlgeschlagene E2E-Tests [gemessen]; „veraltet“ bei großzügiger Zählung bis etwa 42 % [Schätzung]. Flaky Tests und Laufzeiten sind nicht ausgewertet.

**Versteckte Kosten.** Belegt sind die roten Läufe, 9 geprüfte Fehlbefunde in den Review-Funden und mehrfach nicht eingehaltene Mockups. Ein Teil der gesparten Zeit ging ins Prüfen und Nachbessern; wie viel, wissen wir nicht [Eindruck: spürbar].
**Qualität.** Das [Review](ai-code-review.md) fand keinen Logikfehler im Kernablauf, aber toten und doppelten Code (behoben in #184, #185) [belegt].
**Kosten.** Keine zusätzlichen Kosten; wir nutzten ein vorhandenes Abo (etwa 100 bis 120 EUR im Monat, gerechnet mit 120). Verbrauch in der intensivsten Woche etwa 40 %, sonst etwa 20 % des Wochenkontingents, rechnerisch rund 12 und 6 EUR [Schätzung, nicht ausgewertet; die Nutzungsanzeige im Konto könnte es belegen]. Gemessen an der gesparten Zeit gering [Eindruck].

## 5 Risiken, Mensch und AI

| AI unterstützt gut | Mensch nötig |
| --- | --- |
| Vergessenes bedenken: Reviews, Audit, Konsistenzprüfung per Skript | Anforderungen klären, priorisieren, Randfälle durchdenken |
| Tests aus Akzeptanzkriterien | Abläufe verstehen, Abnahme am echten Ergebnis |
| Gerüste und klar beschriebene Aufgaben | Konventionen festlegen (Sprache, Stack) |
| Dokumentation, Grafiken, Branding [Eindruck] | Preise und Fakten an der Quelle prüfen; Entscheidungen mit Teamkontext ([Protokoll](team/ai-protokoll.md)) |

AI ist sinnvoll, wenn Aufgabe und Prüfung klar sind und wir das Ergebnis beurteilen können. Sie ist es nicht, wenn wir den Gegenstand nicht verstehen oder nur der Zusage der AI folgen würden.

**Die wichtigsten Risiken**

1. **Stille Fehler, die kein Test findet** (Interaktionen 3 und 4) [belegt].
2. **Zusagen ohne Ergebnis.** Mockups zugesagt, nicht eingehalten (Interaktion 5). Beispiel: Das Logo verschob sich trotz Issue #243 noch nach #256; erst #269 behob es [belegt].
3. **Verstehen geht verloren, wenn man nur promptet** [Eindruck]: Ohne eigenes Lesen wäre die deutsche Benennung nicht aufgefallen.
4. **Veraltetes oder erfundenes Wissen** (Interaktion 1) [belegt].
5. **Eingeschränkte Unabhängigkeit des Reviews**, weil dasselbe Modell am Code mitarbeitete ([ai-code-review.md](ai-code-review.md#methode)) [belegt]; bei mehreren Fehlern in einer Nachricht ging einer unter [Eindruck].

**Beispiele aus der Abgabewoche (21.12.): AI-Angaben nicht ungeprüft übernehmen**
- `testing.md` führte die Suche (US-07) als „nicht umgesetzt“, der erste Entwurf dieser Auswertung übernahm das; sie existiert. Der Abgleich mit dem Code ergab sieben falsche oder veraltete Stellen, korrigiert in #278 [belegt].
- Verschiedene AI-Sitzungen beantworteten unterschiedlich, wann der Abmelde-Hinweis erscheint; geklärt haben es das Lesen des Codes (`LoginPage.vue`) und ein Browser-Test [belegt].
- Die AI ergänzte beim Entwurf der Kosten eine Obergrenze von etwa 180 EUR, obwohl keine Kosten entstanden waren; wir strichen sie [belegt, Entwurfsverlauf].

Wir konnten das nur bemerken, weil wir das Produkt kennen; bei Sicherheit, Verträgen oder Zahlen für Kunden wären die Folgen größer [Einschätzung].

## 6 MVP geplant und erreicht

| Plan | Erreicht | Quelle |
| --- | --- | --- |
| Konto, Vorrat, Rezeptarchiv, Matching mit fehlenden Zutaten | umgesetzt und getestet | [mvp.md](mvp.md), [Rückverfolgbarkeit](testing.md#rückverfolgbarkeit) |
| Offline lesen | umgesetzt | US-30 |
| Suche (Should, nicht im MVP) | umgesetzt am 21.12. (#268); Unit-Tests, kein E2E, keine Zeitmessung | [testing.md](testing.md#rückverfolgbarkeit) |
| Hosting auf Azure | nicht erreicht (Quote 0); lokal lauffähig | [hosting.md](hosting.md), #27 |
| Rechtstexte | bewusst fiktiv | #36 |
| Gerätetest auf dem Smartphone | manuell ausprobiert, nicht protokolliert [Aussage des Teams] | [geraetetest.md](team/geraetetest.md) |
| Mutation Testing | geplant, nicht gemacht | [testing.md](testing.md) |

Darüber hinaus entstanden Branding, Avatare, Portionen, Zubereitungszeit und Rückgängig im Vorrat. Azure scheiterte an der Quote, nicht an der AI.

## 7 Lessons Learned

*Entwurf; die Formulierung von Punkt 2 und 6 ist bestätigt, die Auswahl der Punkte noch offen.*

1. **Prüfen setzt Sachkenntnis voraus.** Wir fanden die Fehler nur, weil wir das Produkt kennen; AI-Ergebnisse nehmen nur Personen ab, die den Gegenstand verstehen.
2. **Die Qualität der Tests ist die Qualität der Anforderungen.** Wo Anforderungen klar und prüfbar sind, arbeitet die AI stark und testet sich selbst; was nicht gefordert war (Randzustände, Optik), blieb trotz grüner Tests fehlerhaft. Mit mehr Requirements Engineering wäre es nach unserem Eindruck deutlich schneller gegangen [Eindruck, nicht gemessen].
3. **Konventionen vorab festlegen:** Sprache, Stack und Struktur gehören in Auftrag, Projektregeln oder ADR.
4. **Abnahme am sichtbaren Ergebnis, nicht an der Zusage:** Bild neben Bild, Abweichungen einzeln begründet.
5. **Fakten an der Quelle prüfen:** Preise, Verfügbarkeit und Vertragsangaben nur an Originalquellen.
6. **Testumfang gezielt wählen.** Wir würden schlanker testen: pro Änderung die betroffenen Komponenten und Schnittstellen, nicht alles bei jedem Lauf [Eindruck]. Viele Fehler fanden wir erst beim manuellen Ausprobieren. Die CI-Auswertung (Abschnitt 4) stützt das teilweise: Viele rote Läufe waren Pflege veralteter Tests; die Laufzeit haben wir nicht ausgewertet.
7. **Fehler einzeln melden und nachverfolgen:** Mehrere Fehler in einer Nachricht gehen unter.

## 8 Reproduzierbarkeit und Grenzen

- Regeln für AI-Code: `AGENTS.md`; wiederkehrende Prompts: `.agents/skills/`; Tests: [testing.md](testing.md#tests-ausführen); Protokoll: [ai-protokoll.md](team/ai-protokoll.md).
- Die Prompts der Interaktionen 1 bis 5 sind nicht erhalten oder nur sinngemäß bekannt.
- Zeit- und Kostenangaben sind Schätzungen. Die CI-Zahlen stammen vom 21.12.2026 (nur lesend per GitHub-API), die Testzahlen aus dem Lauf 50830516034.
