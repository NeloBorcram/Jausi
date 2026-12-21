# Evaluation und Reflexion

**Kurzfassung:** AI beschleunigte klar umrissene, prüfbare Aufgaben spürbar, etwa die Matching-Funktion und das Grundgerüst.
Bei Fakten, Konventionen, Randzuständen und Optik mussten wir selbst prüfen; dort entstanden unsere Problemfälle.
Viele Fehler fielen erst beim Ausprobieren auf, die CI meldete vor allem veraltete Tests und Formatierung [Eindruck].
Gemessen sind nur Repo- und CI-Zahlen; Zeit und Kosten sind Schätzungen oder Eindrücke.
Wir würden AI wieder einsetzen, aber nur dort, wo wir das Ergebnis beurteilen und prüfen können.

Legende: **[gemessen]** aus Repo oder CI, **[Schätzung]** aus der Erinnerung, **[Eindruck]** subjektiv. Wir setzen sie nur, wo es zählt; ohne Zeichen ist der Satz im Repo belegt.

**Inhalt:**
1 Projektergebnis · 2 Werkzeuge und Modelle · 3 Fünf Interaktionen · 4 Erfolg und Problem
5 Zeit und Kosten · 6 Qualität und rote CI-Läufe · 7 Risiken und Grenzen · 8 Mensch und AI
9 Lessons Learned · 10 Reproduzierbarkeit und Grenzen

## 1 Projektergebnis

Zuerst das Ergebnis: geplanter MVP gegen erreichten Stand.

| Plan | Erreicht | Quelle |
| --- | --- | --- |
| Konto, Vorrat, Rezeptarchiv, Matching mit fehlenden Zutaten | umgesetzt und getestet | [mvp.md](mvp.md), [Rückverfolgbarkeit](testing.md#rückverfolgbarkeit) |
| Offline lesen | umgesetzt | US-30 |
| Suche (Should, nicht im MVP) | umgesetzt am 21.12. (#268); Unit-Tests, kein E2E, keine Zeitmessung | [testing.md](testing.md#rückverfolgbarkeit) |
| Hosting auf Azure | nicht erreicht (Quote 0); lokal lauffähig | [hosting.md](hosting.md), #27 |
| Rechtstexte | bewusst fiktiv | #36 |
| Gerätetest auf dem Smartphone | manuell ausprobiert, nicht protokolliert [Aussage des Teams] | [geraetetest.md](team/geraetetest.md) |
| Mutation Testing | geplant, nicht gemacht | [testing.md](testing.md) |

Darüber hinaus entstanden Branding, Avatare, Portionen, Zubereitungszeit und Rückgängig im Vorrat.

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

Fünf Fälle zeigen, wo AI half und wo nicht: vier problematische und ein Erfolgsfall, verteilt auf Architektur (1), Implementierung (2, 3, 5) und Testing (4); keiner aus den Anforderungen. „Nicht erhalten“ heißt: Der Prompt ist nicht auffindbar; wir rekonstruieren ihn nicht.

### Interaktion 1: Hosting-Empfehlung (problematisch)

**Kontext:** In Phase 2 sollte die AI Hosting-Angebote für Jausi suchen und vergleichen.
**Werkzeug und Modell:** Claude Opus 5.5 im Chat mit Websuche ([hosting.md](hosting.md#kritische-prüfung-der-ai-empfehlungen)).
**Prompt:** Sinngemäß „Hosting-Angebote für uns recherchieren“; der Wortlaut ist nicht erhalten.
**Ergebnis:** Eine lange, überwiegend optimistische Liste mit Preisen. Sechs Aussagen waren widerlegt, eine davon erfunden („Nicht alle im Team haben eine Kreditkarte“).
**Bewertung:** Wie viele Aussagen wir insgesamt prüften, haben wir nicht gezählt; „fast nichts stimmte“ ist ein Eindruck, belegt sind sechs.
**Menschlicher Eingriff:** Beim Einrichten ließ sich ein „Sonderangebot“ nicht finden [Erinnerung]. Danach prüften wir alles selbst auf Anbieterseiten und Preisrechnern.
**Lehre:** Preise und Verfügbarkeit nur an der Quelle prüfen und die AI Links liefern lassen. Im Kundenprojekt wäre ein falscher Preis ein wirtschaftliches und vertragliches Risiko [Einschätzung].

### Interaktion 2: Matching in zwei Durchgängen (Erfolgsfall)

**Kontext:** Issue #25: Matching als reine Funktion, Vertrag in [api.md](api.md), 13 Testfälle in `data/test/matching-cases.csv`.
**Werkzeug und Modell:** Claude Code; das Protokoll nennt kein Modell ([02.12.](team/ai-protokoll.md)).
**Prompt:** Nicht erhalten; belegt ist die Vorgabe im [Issue](https://github.com/NeloBorcram/Jausi/issues/25): Tests zuerst, Funktion danach.
**Ergebnis:** Die Tests (`5c64d61`) und 61 Sekunden später die Funktion (`be51323`); laut [ai-usage.md](ai-usage.md#phase-3--implementierung) bestand sie alle Tests im ersten Anlauf. Nur das CSV-Lesen mit Node `fs` scheiterte an der Typprüfung. Das Modul hat heute 16 Tests.
**Bewertung:** Die Aufgabe war klar und rein funktional, Vertrag und Testdaten lagen vorab fest. Das ist eine Einzelbeobachtung, kein Beleg für ein Verfahren; die 61 Sekunden belegen die Reihenfolge der Commits, nicht getrennte Sitzungen.
**Menschlicher Eingriff:** Wir ließen Tests und Code bewusst getrennt erzeugen und prüften vor dem Push; das Review folgte im PR (#28).
**Lehre:** Wo Anforderung und Prüfung klar sind, arbeitet die AI stark und kann sich selbst testen [Eindruck].

### Interaktion 3: Deutsche Bezeichner im Code (problematisch)

**Kontext:** In den ersten Branches der Implementierung; Doku und API-Vertrag waren deutsch ([ADR-0006](adr/0006-sprache-im-code-und-mehrsprachigkeit.md)).
**Werkzeug und Modell:** Claude und Codex ([ai-usage.md](ai-usage.md#phase-3--implementierung)); das Umbenennen später mit Claude Code.
**Prompt:** Die Sprache im Code war im Auftrag nicht festgelegt; der Wortlaut ist nicht erhalten.
**Ergebnis:** Die AI übernahm die deutschen Fachbegriffe in den Code (`berechneMatching`, `/api/vorrat`, deutsche Pakete) und fragte nicht nach.
**Bewertung:** Aufgefallen ist es erst am 02.12.2026, als wir den Code lasen. Spätes Umbenennen wäre aufwendig geworden [Einschätzung]; dass die AI ohne Rückfrage deutsch benannte, überraschte uns [Eindruck].
**Menschlicher Eingriff:** Wir lasen den Code, weil wir der AI nicht blind vertrauen; über Prompts allein wäre es nicht aufgefallen. Entscheidung: Code englisch, Oberfläche mehrsprachig. Die Umbenennung vor dem Merge (PR #29) sicherten die Matching-Tests ab.
**Lehre:** Konventionen wie die Sprache vorab festlegen und den erzeugten Code selbst lesen.

### Interaktion 4: Falsche Navigation trotz grüner Tests (problematisch)

**Kontext:** Die AI erzeugte Tests, Reviews und ein Audit für Anmeldung und Navigation.
**Werkzeug und Modell:** Claude Code für Tests, Reviews und Audit (mit zweitem Modell); das UX-Review ebenfalls mit AI.
**Prompt:** Nicht erhalten.
**Ergebnis:** Alle Tests waren grün, Reviews und Audit ohne Befund. Trotzdem sahen Angemeldete „Anmelden“ und „Konto anlegen“, etwa offline.
**Bewertung:** Erst das UX-Review nannte es als einen von 20 Befunden, und nur für offline und Serverfehler. Ursache war, dass der Zustand „unbekannt“ als abgemeldet galt ([testing.md](testing.md#fehlerhafte-ai-ergebnisse)).
**Menschlicher Eingriff:** Am 03.12.2026 fiel uns beim Benutzen auf, dass „Konto anlegen“ für Angemeldete keinen Sinn ergibt; danach wurde der Zustand korrigiert.
**Lehre:** Grüne Tests beweisen keine richtige Oberfläche. Ein Mensch klickt die App durch, besonders in Randzuständen, und diese gehören in die Testfälle.

### Interaktion 5: Frontend-Design der AI überlassen (problematisch)

**Kontext:** Wir wollten Entwurf und Umsetzung des Frontends der AI überlassen.
**Werkzeug und Modell:** Claude (Opus 5.5, Sonnet 5.5) in Claude Code und Chat; eine Sitzung erzeugte Mockups, eine andere setzte sie um.
**Prompt:** Der Auftrag stammt aus einem älteren Chat, der bei einer Migration verloren ging; nicht erhalten.
**Ergebnis:** Das erste Design gefiel nicht. Die danach abgenommenen Mockups (PRs #140–#144) wurden mehrfach nicht eingehalten, etwa die Avatar-Seite (#174, nachgezogen in #224).
**Bewertung:** Aufgefallen ist es beim Zeigen einer Demo-Vorschau neben den Mockup-Bildern [Erinnerung]. Die AI sagte Mockup-Treue zu und hielt sie nicht ein [Eindruck].
**Menschlicher Eingriff:** Wir verglichen jede Umsetzung von Hand, was Zeit kostete [Eindruck, nicht gemessen]. Danach galt eine feste Regel (13.12.): Bilder bei 360 und 320 px, Abweichungen begründet, eine zweite AI-Sitzung prüft; ob das genügt, ist nicht belegt.
**Lehre:** Die Abnahme gehört an einen sichtbaren Vergleich statt an die Zusage, und Entwurf und Umsetzung nehmen wir getrennt ab.

## 4 Erfolg und Problem im Vergleich

Die Fälle unterscheiden sich vor allem darin, ob sich das Ergebnis automatisch prüfen ließ.

| | Interaktion 2 (Erfolg) | 1 Hosting | 3 Bezeichner | 4 Navigation | 5 Design |
| --- | --- | --- | --- | --- | --- |
| Aufgabentyp | klar umrissen, funktional | Fakten | unausgesprochene Regel | Randzustände | Geschmack |
| Automatisch prüfbar | ja (CSV-Tests) | nein | nein | nein, nicht formuliert | nein |
| Vorgabe vorab | Vertrag, Testdaten, Ablauf | keine Quellenvorgabe | Sprache fehlte | Randzustand fehlte | Mockup zugesagt |
| Aufwand der Korrektur | eine Typkorrektur | alles neu prüfen | mehrere Module | ein Zustand | mehrere Runden |
| Fehler gefunden von | Test | uns | uns | uns | uns |

Je klarer Anforderung und Prüfung, desto besser die AI; was nicht gefordert war, blieb trotz grüner Tests fehlerhaft [Eindruck].

## 5 Zeit und Kosten

Arbeitszeit, Prompting und Prüfaufwand haben wir nicht erfasst; die Tabelle trennt Gemessenes von Schätzung und Eindruck.

| Art | Aussage |
| --- | --- |
| gemessen | 325 Commits auf `main` in 68 Tagen, 191 gemergte PRs (23.11. bis 21.12.) |
| Schätzung | Aufwand etwa 40 bis 50 Stunden: drei bis sechs Wochenenden, meist zwei Sitzungen zu je vier Stunden |
| Eindruck | Ohne AI erst nach etwa einem halben Jahr oder gar nicht auf diesem Stand; hängt vom Können ab, nicht messbar |
| Eindruck | Zeitgewinn bei Features, Design, Grafiken und beim Arbeiten vom Handy; Test-zuerst hätten wir sonst nicht betrieben |

**Versteckte Kosten:** Ein Teil der gesparten Zeit ging ins Prüfen und Nachbessern: rote CI-Läufe (Abschnitt 6), geprüfte Fehlbefunde in den Review-Funden (9 von 27) und die von Hand verglichenen Mockups. Wie viel das war, wissen wir nicht [Eindruck: spürbar].
**Kosten:** Es entstanden keine zusätzlichen Kosten; wir nutzten ein vorhandenes Abo (etwa 100 bis 120 EUR im Monat, gerechnet mit 120). Der Verbrauch lag in der intensivsten Woche bei etwa 40 %, sonst bei etwa 20 % des Wochenkontingents, rechnerisch rund 12 und 6 EUR [Schätzung, nicht ausgewertet]. Gemessen an der gesparten Zeit sind sie gering [Eindruck].

## 6 Qualität und rote CI-Läufe

Das [Review](ai-code-review.md) fand 27 Punkte: 11 echt, 9 falsch, 7 irrelevant. Es fand keinen Logikfehler im Kernablauf, aber toten und doppelten Code (behoben in #184 und #185).
Am 21.12. liefen auf `main` 910 Frontend-, 324 Backend- und 1050 E2E-Tests bei 81,5 % Zeilenabdeckung im Frontend [gemessen, CI-Lauf 50830516034]. Ältere Zahlen (11.12.) stehen in [testing.md](testing.md#messwerte); ihre Zählweise ist ungeklärt.

Die CI zeigt, wie viel Pflege die Tests kosteten. Von 1153 Läufen beider Workflows waren 66 rot (5,7 %), bei „App CI“ allein 56 von 564 [gemessen, Stand 21.12.]. Die frühere Angabe „55 von 418“ war eine ältere Abfrage nur dieses Workflows. Der Median eines grünen Laufs lag bei 7,4 Minuten (letzte 40, nicht neu gemessen).
„Rot“ heißt: Ein Prüflauf der CI schlug fehl. 46 der 66 Läufe liefen auf Branches vor dem Merge, 20 auf `main`; dass jeder Fehler behoben wurde, ist nicht für alle belegt. Die Einordnung stützt sich nur auf den nächsten Commit.

```mermaid
pie showData title 66 rote CI-Läufe nach Ursache (Stand 21.12.)
    "Veralteter Test" : 17
    "Format, Lint, Build, Doku-Prüfung" : 17
    "Unklar, Test und Produkt angepasst" : 16
    "Echter Produktmangel (meist Layout)" : 7
    "Geplant rot (Test zuerst)" : 7
    "Infrastruktur" : 2
```

43 Läufe (65 %) hatten fehlgeschlagene E2E-Tests; „veraltet“ bei großzügiger Zählung bis etwa 42 % [Schätzung]. Flaky Tests und Laufzeiten sind nicht ausgewertet.

## 7 Risiken und Grenzen

Die fünf wichtigsten Risiken aus unseren Fällen:

1. **Stille Fehler, die kein Test findet** (Interaktionen 3 und 4).
2. **Zusagen ohne Ergebnis** (Interaktion 5). Das Logo verschob sich trotz Issue #243 noch nach #256; erst #269 behob es.
3. **Verstehen geht verloren, wenn man nur promptet:** Ohne eigenes Lesen wäre die deutsche Benennung nicht aufgefallen [Eindruck].
4. **Veraltetes oder erfundenes Wissen** (Interaktion 1).
5. **Eingeschränkte Unabhängigkeit des Reviews**, weil dasselbe Modell am Code mitarbeitete ([ai-code-review.md](ai-code-review.md#methode)). Bei mehreren Fehlern in einer Nachricht ging einer unter [Eindruck].

**Drei Beispiele aus der Abgabewoche (21.12.): AI-Angaben nicht ungeprüft übernehmen**
- `testing.md` führte die Suche (US-07) als „nicht umgesetzt“, der erste Entwurf dieser Auswertung übernahm das; sie existiert. Der Abgleich mit dem Code ergab sieben falsche oder veraltete Stellen, korrigiert in #278.
- Verschiedene AI-Sitzungen beantworteten unterschiedlich, wann der Abmelde-Hinweis erscheint; geklärt haben es das Lesen des Codes (`LoginPage.vue`) und ein Browser-Test.
- Beim Entwurf der Kosten ergänzte die AI eine Obergrenze von etwa 180 EUR, obwohl keine Kosten entstanden waren; wir strichen sie.

Wir konnten das nur bemerken, weil wir das Produkt kennen; bei Sicherheit, Verträgen oder Zahlen für Kunden wären die Folgen größer [Einschätzung].

## 8 Mensch und AI

Daraus folgt, wer was übernimmt.

| AI unterstützt gut | Mensch nötig |
| --- | --- |
| Vergessenes bedenken: Reviews, Audit, Konsistenzprüfung per Skript | Anforderungen klären, priorisieren, Randfälle durchdenken |
| Tests aus Akzeptanzkriterien | Abläufe verstehen, Abnahme am echten Ergebnis |
| Gerüste und klar beschriebene Aufgaben | Konventionen festlegen (Sprache, Stack) |
| Dokumentation, Grafiken, Branding [Eindruck] | Preise und Fakten prüfen; Entscheidungen mit Teamkontext |

AI ist sinnvoll, wenn Aufgabe und Prüfung klar sind und wir das Ergebnis beurteilen können. Sie ist es nicht, wenn wir den Gegenstand nicht verstehen oder nur der Zusage der AI folgen würden.

## 9 Lessons Learned

*Entwurf; die Formulierung von Punkt 2 und 6 ist bestätigt, die Auswahl der Punkte noch offen.*

1. **Prüfen setzt Sachkenntnis voraus.** Wir fanden die Fehler nur, weil wir das Produkt kennen (Interaktionen 3 und 4, Beispiele vom 21.12.). Künftig nehmen nur Personen AI-Ergebnisse ab, die den Gegenstand verstehen.
2. **Die Qualität der Tests ist die Qualität der Anforderungen.** Klare Anforderungen ließen die AI sich selbst testen (Interaktion 2); was nicht gefordert war, blieb trotz grüner Tests fehlerhaft (Interaktionen 4 und 5). Künftig investieren wir früher in Requirements und Randfälle, was es nach unserem Eindruck deutlich beschleunigt hätte [Eindruck].
3. **Konventionen vorab festlegen.** Die deutsche Benennung entstand, weil die Sprache fehlte (Interaktion 3). Sprache, Stack und Struktur kommen künftig in Auftrag, Projektregeln oder ADR.
4. **Abnahme am sichtbaren Ergebnis.** Die Mockups wurden zugesagt, aber nicht eingehalten (Interaktion 5). Wir legen Bild neben Bild und begründen jede Abweichung.
5. **Fakten an der Quelle prüfen.** Die Hosting-Liste enthielt widerlegte und erfundene Angaben (Interaktion 1). Preise, Verfügbarkeit und Verträge prüfen wir nur an Originalquellen.
6. **Testumfang gezielt wählen.** Viele rote Läufe waren Pflege veralteter Tests (Abschnitt 6), und viele Fehler fanden wir erst beim Ausprobieren. Künftig testen wir pro Änderung die betroffenen Komponenten und Schnittstellen statt alles bei jedem Lauf [Eindruck].
7. **Fehler einzeln melden.** Bei mehreren Fehlern in einer Nachricht ging einer unter (Abschnitt 7). Künftig gilt ein Fehler pro Meldung, mit Rückbestätigung.

## 10 Reproduzierbarkeit und Grenzen

Regeln für AI-Code stehen in `AGENTS.md`, wiederkehrende Prompts in `.agents/skills/`, Testbefehle in [testing.md](testing.md#tests-ausführen).
Die Prompts der Interaktionen 1 bis 5 sind nicht erhalten oder nur sinngemäß bekannt; künftig sichern wir Aufträge und Chats.
Zeit- und Kostenangaben sind Schätzungen. Die CI-Zahlen stammen vom 21.12.2026 (nur lesend per GitHub-API), die Testzahlen aus dem Lauf 50830516034.
