# Evaluation und Reflexion

**Kurzfassung:** Wir bewerten den AI-Einsatz in Jausi über alle Phasen, anhand von fünf Interaktionen.
AI beschleunigte klar umrissene, prüfbare Aufgaben; Fakten, Konventionen, Randzustände und Optik mussten wir selbst prüfen.
Kennzeichnung: **[gemessen]** aus Repo oder CI, **[Schätzung]** aus der Erinnerung, **[Eindruck]** subjektiv, **[belegt]** mit Quelle im Repo.
Die Bewertung stammt von uns; die AI half beim Ordnen und Formulieren.

## 1. Werkzeuge und Modelle

| Phase | Werkzeuge und Modelle | Wofür |
| --- | --- | --- |
| Requirements (1) | Codex im Chat; Claude Opus 5.5 und Sonnet 5.5 im Chat | Stories entwerfen, auf Lücken prüfen, zweite Meinung |
| Architektur (2) | Claude Opus 5.5 im Chat, mit Websuche; Codex für ADR-Vorlage und CI | Varianten, Risiken, Gegen-Audit, Hosting |
| Implementierung (3) | Codex (Grundgerüst); Claude Code mit Sonnet 5.5, Opus 5.5, Haiku 5.5 | Funktionen, Tests, Refactoring, Skripte |
| Testing (4) | Claude Code (Opus 5.5, Sonnet 5.5; Fable 5.2 als zweites Modell beim Audit) | Tests aus Akzeptanzkriterien, Review, Audit |
| Logo, Figuren | Google Gemini | Bilder ([branding.md](branding.md)) |

Quellen: [ai-usage.md](ai-usage.md), [AI-Protokoll](team/ai-protokoll.md) mit 105 Einträgen [belegt], [testing.md](testing.md), [ai-code-review.md](ai-code-review.md).

## 2. Fünf Interaktionen

Wir wählten vier problematische Fälle und einen Erfolgsfall zum Vergleich.
K1 deckt die Architektur ab, K3, K4 und K9 die Implementierung, K5 das Testing.
In der Anforderungsphase haben wir keinen Fall analysiert.
„Nicht erhalten“ heißt: Der Wortlaut des Prompts ist nirgends mehr auffindbar; wir rekonstruieren ihn nicht.

### K1: Hosting-Empfehlung (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Nach den Anforderungen sollte die AI Hosting-Möglichkeiten für Jausi suchen und vergleichen. |
| Tool und Modell | Claude Opus 5.5 im Chat, mit Websuche ([hosting.md](hosting.md#kritische-prüfung-der-ai-empfehlungen)). |
| Prompt | Sinngemäß: Hosting-Angebote für uns recherchieren. Der Wortlaut ist nicht erhalten. |
| Result | Eine lange Auflistung mit Preisen und Aussagen zu mehreren Anbietern, überwiegend optimistisch. |
| Evaluation | Sechs Aussagen hielten unserer Prüfung nicht stand, eine war erfunden („Nicht alle im Team haben eine Kreditkarte“) [belegt]. Der Render-Preis galt nur für eine Person (Team etwa 38 statt 13 USD). Render gratis schläft ein und löscht die Datenbank nach 30 Tagen. Der Hetzner-Server im Preisrechner hatte nur 1 GB. Netcup „Lite“ war falsch gedeutet. Wie viele Aussagen insgesamt geprüft wurden, haben wir nicht gezählt; „fast nichts stimmte“ ist ein Eindruck, belegt sind sechs. Die Auflistung war umfangreicher als nötig und brachte wenig Mehrwert [Eindruck]. Wir vertrauten dem ersten Ergebnis, bis der erste Praxisversuch scheiterte [Eindruck]. |
| Human Intervention | Aufgefallen ist es beim Einrichten eines der gefundenen Angebote: Das als „Sonderangebot“ beschriebene Angebot ließ sich auf der Anbieterseite nicht finden [Erinnerung]. Danach prüften wir die Angaben selbst auf Anbieterseiten und Preisrechnern. Vergleichsportale waren oft veraltet. Das Ergebnis steht in [hosting.md](hosting.md). Den Zeitaufwand haben wir nicht gemessen [Eindruck: spürbar]. |
| Lessons Learned | Bei Preisen, Verfügbarkeit und Sonderangeboten kann man sich nicht auf AI verlassen; verlässlich waren nur Anbieterseiten und Preisrechner. Nächstes Mal soll die AI Links zu Anbieterseiten liefern und wir prüfen selbst. Wer hostet, muss die Anwendung auf geringen Ressourcenbedarf auslegen, weil viele Angebote teurer oder an Bedingungen geknüpft sind [Eindruck]. In einem Kundenprojekt hätten wir einen Preis zugesagt, der auf falschen Angaben beruht: ein wirtschaftliches und vertragliches Risiko [Einschätzung, nicht eingetreten]. |

### K3: Matching in zwei Durchgängen (Erfolgsfall)

| Feld | Inhalt |
| --- | --- |
| Context | Issue #25: Matching als reine TypeScript-Funktion (NFR-05) mit Vertrag in [api.md](api.md) und 13 Fällen in `data/test/matching-cases.csv`. |
| Tool und Modell | Claude Code; das Protokoll nennt kein Modell ([AI-Protokoll 02.12.](team/ai-protokoll.md)). |
| Prompt | Nicht erhalten. Belegt ist die Vorgabe im [Issue #25](https://github.com/NeloBorcram/Jausi/issues/25): Tests zuerst, Funktion danach. |
| Result | Commit `5c64d61` mit den Tests gegen leere Rümpfe (02.12. 23:42), Commit `be51323` mit der Funktion 61 Sekunden später [belegt]. Laut [ai-usage.md](ai-usage.md#phase-3--implementierung) bestand sie alle Tests im ersten Anlauf. Einziger Fehler: Das CSV-Lesen mit Node `fs` scheiterte an der Typprüfung und läuft jetzt über einen Vite-Import. PR #28, gemergt am 03.12. um 00:08. |
| Evaluation | Das Modul hat heute 16 Tests: 13 Fälle aus der CSV, eine Prüfung der Fallzahl, zwei Randfälle [gemessen am Stand von 21.12.]. Die Aufgabe war klar umrissen und rein funktional, Vertrag und Testdaten lagen vorab fest. Das ist eine Einzelbeobachtung, kein Beleg für ein Verfahren. Der Abstand von 61 Sekunden belegt die Reihenfolge der Commits, nicht getrennte Sitzungen; „getrennte Durchgänge“ stützt sich auf das Protokoll. |
| Human Intervention | Wir ließen Tests und Code bewusst getrennt erzeugen. Code und Tests prüften wir vor dem Push, das Review folgte im PR. |
| Lessons Learned | Wo Anforderungen und Ergebnis klar und prüfbar sind, arbeitet die AI stark und kann sich selbst testen [Eindruck]. Das ist der Gegenpol zu K1, K4, K5 und K9. |

### K4: Deutsche Bezeichner im Code (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | In den ersten Branches erzeugte die AI Code, Pakete und API-Pfade. Doku und API-Vertrag waren deutsch ([ADR-0006](adr/0006-sprache-im-code-und-mehrsprachigkeit.md)). |
| Tool und Modell | Claude und Codex ([ai-usage.md](ai-usage.md#phase-3--implementierung)); das Umbenennen später mit Claude Code. |
| Prompt | Die Sprache im Code war im Auftrag nicht festgelegt. Der Wortlaut ist nicht erhalten. |
| Result | Die AI übernahm die deutschen Fachbegriffe in den Code (`berechneMatching`, `/api/vorrat`, deutsche Pakete) und fragte nicht nach der Sprache [belegt]. Naheliegende Ursache: Doku und Vertrag waren deutsch, die AI folgte dem Kontext [Vermutung, nicht geprüft]. |
| Evaluation | Die Abweichung fiel erst am 02.12.2026 auf, als wir den Code selbst lasen [belegt]. Auf Dauer wäre sie ein echtes Problem gewesen: Teams sind oft international, und spätes Umbenennen wäre aufwendig geworden [Einschätzung]. Dass die AI ohne Rückfrage deutsch benannte, obwohl englisch der Normalfall ist, hat uns überrascht [Eindruck]. |
| Human Intervention | Wir lasen den Code, um ihn zu verstehen und weil wir der AI nicht blind vertrauen. Über Prompts allein hätten wir es nicht bemerkt. Entscheidung (ADR-0006): Code und Kommentare englisch, Oberfläche über Sprachdateien mehrsprachig. Vertrag und Pakete wurden vor dem Merge umbenannt (PR #29 mit Folgecommits). Die Matching-Tests sicherten das Umbenennen ab; der einzige Fehler war ein verschobener Dateipfad [belegt]. |
| Lessons Learned | Konventionen wie die Sprache im Code vorab in Auftrag, Projektregeln oder ADR festlegen. Den erzeugten Code selbst lesen. Frühes Erkennen hielt den Schaden klein [belegt]. Die Dokumentation ist deutsch, weil die Abgabe es verlangt; bei freier Wahl hätten wir sie englisch geschrieben [Einschätzung]. |

### K5: Falsche Navigation trotz grüner Tests (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Die AI erzeugte Tests, Reviews und ein Audit für Anmeldung und Navigation ([ai-usage.md](ai-usage.md#phase-3--implementierung)). |
| Tool und Modell | Claude Code für Tests, Reviews und Audit mit zweitem Modell; das UX-Review ebenfalls mit AI. |
| Prompt | Nicht erhalten. |
| Result | Unit-, E2E- und Barrierefreiheitstests waren grün, Reviews und Audit ohne Befund. Angemeldete sahen trotzdem „Anmelden“ und „Konto anlegen“, etwa offline oder bei Serverfehlern [belegt]. |
| Evaluation | Erst das AI-gestützte UX-Review nannte es als einen von 20 Befunden, und nur für offline und Serverfehler. Ursache: Der Zustand „unbekannt“ galt als abgemeldet. Der Fehler war für Nutzer deutlich sichtbar; dass die AI-Prüfungen ihn nicht fanden, hat uns überrascht [Eindruck]. Tests und Reviews prüfen nur, was vorher formuliert wurde [Einschätzung]. Details: [testing.md](testing.md#fehlerhafte-ai-ergebnisse). |
| Human Intervention | Am 03.12.2026 fiel uns beim Benutzen der App auf, dass „Konto anlegen“ für Angemeldete keinen Sinn ergibt. Danach wurde der Zustand korrigiert. |
| Lessons Learned | Grüne Tests und AI-Reviews beweisen keine richtige Oberfläche. Ein Mensch muss die App selbst durchklicken, besonders in Randzuständen (offline, Fehler, unbekannt). Randzustände gehören ausdrücklich in die Testfälle. |

### K9: Frontend-Design der AI überlassen (problematisch)

| Feld | Inhalt |
| --- | --- |
| Context | Die AI sollte ein Frontend-Design für Jausi entwerfen und umsetzen; wir wollten das möglichst ganz der AI überlassen. |
| Tool und Modell | Claude (Opus 5.5, Sonnet 5.5) in Claude Code und im Chat. Eine AI-Sitzung in der Rolle UX erzeugte Mockups, eine andere setzte sie um ([AI-Protokoll 05.12.](team/ai-protokoll.md)). |
| Prompt | Der ursprüngliche Frontend-Auftrag stammt aus einem älteren Chat, der bei einer Migration nicht erhalten blieb. |
| Result | Zuerst ein Design, das uns nicht passte. Nach unserer Rückmeldung kamen Mockups, die wir abnahmen (umgesetzt in den PRs #140 bis #144). Die Oberfläche wich danach sichtbar von den Mockups ab, auch später noch: Die Avatar-Seite (#174) wich ab und wurde nach Variante B nachgezogen (#224). Am 21.12. folgte ein Design-Durchgang (#261, #264, #268, #271). |
| Evaluation | Die Abweichung fiel spätestens auf, als wir eine Demo-Vorschau zeigen mussten und die laufende Version neben den Mockup-Bildern lag [Erinnerung]. Die AI sagte die Umsetzung nach Mockup zu und hielt sie nicht ein [Eindruck]. Geschmacksfragen lassen sich nicht automatisch prüfen; unsere Tests waren nicht dafür gebaut. |
| Human Intervention | Wir griffen mehrfach ein: beim ersten Design, dann bei jeder Umsetzung durch manuellen Abgleich mit den Mockups. Das kostete zusätzliche Zeit [Eindruck, nicht gemessen]. Folge war eine feste Regel (13.12.): Vorher-, Mockup- und Nachher-Bilder bei 360 und 320 px, Abweichungen einzeln begründet, eine zweite AI-Sitzung prüft gegen das Mockup. Spätere Änderungen liefen so [aus der PR-Praxis, nicht ausgewertet]. Ob die Regel das Problem vollständig löste, ist nicht belegt. |
| Lessons Learned | Die Abnahme gehört an einen sichtbaren Vergleich (Bild neben Bild), nicht an die Zusage der AI. Optik ist schwer automatisch prüfbar; es braucht einen Menschen oder eine feste, bildbasierte Prüfung. Entwurf und Umsetzung der AI getrennt abnehmen. |

**Randnotiz K8:** Offline-Tests mit fester Uhr (3. Dezember) schlugen ab 10.12.2026 fehl, als die Offline-Kopie nach sieben Tagen als veraltet galt.
Die CI war rot; der Fix setzte eine feste Uhr in den Tests (PR #169, nur Testcode) [belegt].
Wir haben keinen Protokolleintrag zu diesem Fall und wählten ihn deshalb nicht als Interaktion.

## 3. Erfolg und Problem im Vergleich

| Kriterium | Erfolgsfall K3 | Problemfälle |
| --- | --- | --- |
| Aufgabe | klar umrissen, rein funktional | K1 Faktenaussagen; K4 unausgesprochene Regel; K5 Randzustände; K9 Geschmack, offene Form |
| Prüfbarkeit | Tests aus CSV, sofort | K1 nur über Anbieterseiten; K4 durch Lesen; K5 durch Ausprobieren; K9 nur durch Hinsehen |
| Vorgabe | Vertrag, Testdaten und Ablauf vorab | K4 Sprache fehlte; K5 Randzustand nicht formuliert; K9 Mockup zugesagt, nicht eingehalten |
| Aufwand der Korrektur | eine Typkorrektur | K4 Umbenennung mehrerer Module; K9 mehrere Runden |
| Bemerkt durch | Test | K1, K4, K5, K9: wir selbst |

Der Vergleich stützt sich auf einen einzigen Erfolgsfall.
Weitere gelungene Fälle gab es, etwa Review-Funde wie die umgehbare Login-Sperre ([testing.md](testing.md#gefundene-fehler)); wir haben sie nicht als Interaktion analysiert.
Unser Eindruck: Je klarer Anforderung und Prüfung, desto besser die AI; wo etwas nicht ausdrücklich gefordert war, blieben Fehler trotz grüner Tests.

## 4. Zeit, Produktivität und Qualität

### Gemessen

| Messgröße | Wert | Quelle |
| --- | --- | --- |
| Commits auf `main` | 325 in 68 Tagen (14.10. bis 21.12.2026) | `git log` |
| Gemergte Pull Requests | 191 (23.11. bis 21.12.2026) | GitHub |
| Rote CI-Läufe | 66 von 1153 beider Workflows (5,7 %); „App CI“ allein 56 von 564 | GitHub Actions, Stand 21.12. |
| Dauer eines grünen Laufs | Median 7,4 Minuten | GitHub Actions, letzte 40 |
| Tests am 21.12. (Lauf auf `main`, `3c0f848`) | 910 Frontend, 324 Backend, 1050 E2E (3 × 350); Zeilenabdeckung Frontend 81,5 % | CI-Log, Lauf 50830516034 |
| Tests am 11.12. | 585 Frontend, 274 Backend, 431 E2E; Abdeckung 83,0 % und 94,5 % | [testing.md](testing.md#messwerte) |
| Review-Funde | 27, davon 11 echt, 9 falsch, 7 irrelevant | [ai-code-review.md](ai-code-review.md) |

Die Testzahlen beider Stände sind nicht unmittelbar vergleichbar; wir haben die Zählweise der älteren Zahlen nicht nachgeprüft.
Die zweite CI („CI“) ist die Dokumentationsprüfung, kein früherer Name von „App CI“.

### Nicht gemessen
Arbeitszeit haben wir nicht erfasst, ebenso wenig Aufwand für Prompten, Prüfen und Korrigieren.
Einen Vergleich ohne AI gibt es nicht.

### Geschätzt und subjektiv
- **Aufwand:** An etwa drei bis sechs Wochenenden arbeitete ein Teammitglied intensiv, meist in zwei Sitzungen von je etwa vier Stunden: grob 40 bis 50 Stunden [Schätzung aus der Erinnerung].
- **Ohne AI:** Wir hätten nach unserer Einschätzung erst nach mehreren Monaten, etwa einem halben Jahr, einen vergleichbaren Stand erreicht oder abgebrochen [Eindruck, nicht messbar; hängt vom eigenen Können ab].
- **Wo AI Zeit sparte:** bei Features und Design, einschließlich der Maskottchen und Grafiken, die wir selbst nicht gezeichnet hätten, und beim Arbeiten vom Handy aus [Eindruck].
- **Tests:** Test-zuerst im jetzigen Umfang hätten wir ohne AI vermutlich nicht betrieben [Eindruck].

### Versteckte Kosten
Belegt sind 66 rote CI-Läufe, 9 Fehlbefunde unter 27 Review-Funden, die geprüft werden mussten, und mehrfach nicht eingehaltene Mockups (K9).
Ein Teil der gesparten Zeit ging in Prüfen und Nachbessern; wie viel, haben wir nicht gemessen [Eindruck: spürbar, hier und da].
Die CI-Auswertung (Methode: Dateiliste zwischen rotem und nächstem Commit, nur lesend):
- 43 der 66 roten Läufe (65 %) hatten fehlgeschlagene E2E-Tests [gemessen].
- 17 (26 %) betrafen eindeutig veraltete Tests nach geändertem Verhalten; bei großzügiger Zählung bis etwa 42 % [Schätzung].
- Nur etwa 7 Läufe zeigten einen echten Produktmangel (meist Layout oder CSS); 7 weitere waren geplant rote Test-zuerst-Commits.
- 17 (26 %) scheiterten an Format, Lint, Build oder Dokumentationsprüfung, 2 an der Infrastruktur.
- Die Einordnung stützt sich nur auf den jeweils nächsten Commit; flaky Tests sind nicht sichtbar, weil ein Wiederholungslauf sie grün macht. Laufzeiten wurden nicht ausgewertet.

### Qualität und Wartbarkeit
Das [Review](ai-code-review.md) fand kein Logikproblem im Kernablauf, aber toten und doppelten Code, der in #184 und #185 behoben wurde [belegt].
Testgetriebenes Vorgehen und die Abdeckung (Schwelle 80 %, eine eigene Hürde, keine Kursvorgabe) erhöhten die Absicherung; die Automatik fand im Verhältnis wenige Fehler, die ein Mensch beim Ausprobieren sofort sah [Eindruck].
Falsche Angaben fanden wir auch in der eigenen Dokumentation (siehe Abschnitt 5).

### Kosten
Es entstanden keine zusätzlichen Kosten; wir nutzten ein vorhandenes Abo.
Der Verbrauch lag nach der Erinnerung in der intensivsten Woche bei etwa 40 Prozent des Wochenkontingents, in einer normalen Woche bei etwa 20 Prozent [Schätzung, nicht ausgewertet].
Gemessen an der gesparten Zeit empfinden wir die Kosten als gering [Eindruck].
Hosting: [hosting.md](hosting.md).

## 5. Risiken und Grenzen

1. **Stille Fehler, die kein Test findet.** Tests und Reviews prüfen nur, was formuliert wurde (K5, K4). Ein Mensch muss die App durchklicken, besonders in Randzuständen [belegt].
2. **Zusagen stimmen nicht immer mit dem Ergebnis überein.** Mockups wurden zugesagt und nicht eingehalten (K9). Beispiel Kopfzeile: Issue #243 forderte einen Zurück-Chip, der das Logo nicht verdrängt; nach #256 rückte das Logo auf Konto, Datenschutz und Impressum weiter nach rechts, erst #269 behob es [belegt]. Wir nehmen deshalb am sichtbaren Ergebnis oder am Code ab.
3. **Verstehen geht verloren, wenn man nur promptet.** Ohne eigenes Lesen wäre die deutsche Benennung nicht aufgefallen (K4) [Eindruck]. Man muss nicht alles selbst schreiben können, aber verstehen, was im Hintergrund passiert.
4. **Bedienbarkeit leidet.** Ohne klare Anforderung kann ein Ablauf entstehen, der für Nutzer keinen Sinn ergibt (K5) [Eindruck].
5. **Unklare Anforderungen führen zu Lücken.** Was nicht eindeutig gefordert ist, setzt die AI manchmal nicht um [Eindruck].
6. **Hinweise gehen verloren.** Bei mehreren Fehlern in einer Nachricht konzentrierte sich die AI auf einzelne; der wiederholt gemeldete Logo-Fehler (#243) ging nach unserem Eindruck unter. Gegenmaßnahme: ein Fehler pro Meldung, mit Rückbestätigung.
7. **Veraltetes oder erfundenes Wissen.** K1: sechs widerlegte Aussagen, eine erfundene [belegt].
8. **Abhängigkeiten.** Pakete aus Drittquellen gelten zunehmend als Angriffsfläche [Beobachtung aus Medien, keine eigene Messung]. Bei uns wurde eine am selben Tag veröffentlichte Redocly-Version durch eine ältere ersetzt ([ai-usage.md](ai-usage.md)) [belegt, klein].
9. **Randfälle nicht verlässlich.** AI-Reviews fanden durchaus Randfälle (umgehbare Login-Sperre, Sitzungen nach Kontolöschung), aber nicht zuverlässig (K5). Man muss gezielt fragen: „Was passiert, wenn …?“ [Eindruck mit Gegenbeispiel].
10. **Eingeschränkte Unabhängigkeit des Reviews.** Dasselbe Modell arbeitete an Teilen des Codes mit ([ai-code-review.md](ai-code-review.md#methode)) [belegt].

**Beispiele aus der Abgabewoche (21.12.):** AI-Angaben nicht ungeprüft übernehmen.
- **Veralteter Status in der Doku.** `testing.md` führte die Suche (US-07) als „nicht umgesetzt“, und der erste Entwurf dieser Auswertung übernahm das. Die Suche existiert (`searchRecipes.ts` mit Test). Beim Lesen fiel es uns auf; der Abgleich mit dem Code ergab sieben falsche oder veraltete Stellen, korrigiert in #278 [belegt].
- **Wechselnde Aussage zum Abmelde-Hinweis.** Verschiedene AI-Sitzungen beantworteten, wann der Hinweis auf der Anmeldeseite erscheint, unterschiedlich. Geklärt haben es erst das Lesen des Codes (`LoginPage.vue`) und ein Test im Browser [belegt]. Für die Live-Demo war das entscheidend.
- **Erfundene Kostenobergrenze.** Beim Entwurf des Abschnitts „Kosten“ ergänzte die AI eine Obergrenze von etwa 180 EUR, obwohl keine zusätzlichen Kosten entstanden waren. Wir strichen sie [belegt, Entwurfsverlauf]. Deshalb muss die Bewertung von uns kommen; AI-Texte sind nur Formulierungshilfe.

**Einordnung:** Wir konnten diese Fehler nur bemerken, weil wir das Produkt und seine Entwicklung kennen.
Wer den Stand nicht kennt, hätte die Angaben übernommen.
Hier waren die Folgen klein; bei Sicherheit, Verträgen oder Zahlen für Kunden wären sie deutlich kritischer [Einschätzung].

## 6. Mensch und AI

**AI unterstützt gut:**
- Dinge bedenken und prüfen, die wir vergessen hätten (Reviews, Audit, Konsistenzprüfung per Skript).
- Tests aus Akzeptanzkriterien.
- Schnelle Gerüste und klar beschriebene Aufgaben (K3).
- Dokumentation, Grafiken und Branding [Eindruck].

**Wir entscheiden:**
- Anforderungen klären und priorisieren, Randfälle durchdenken.
- Technische Abläufe verstehen.
- Abnahme am echten Ergebnis.
- Konventionen festlegen (Sprache, Stack).
- Preise und Fakten an der Quelle prüfen.
- Entscheidungen mit Teamkontext (Technologie, Sitzungsdauer, Offline); siehe [AI-Protokoll](team/ai-protokoll.md).

AI ist sinnvoll, wenn Aufgabe und Prüfung klar sind und wir das Ergebnis beurteilen können.
Sie ist es nicht, wenn wir den Gegenstand nicht verstehen oder das Ergebnis nur an der Zusage der AI messen würden.

## 7. MVP: geplant und erreicht

| Plan | Erreicht | Quelle |
| --- | --- | --- |
| Konto, Vorrat, Rezeptarchiv, Matching mit fehlenden Zutaten | umgesetzt und getestet | [mvp.md](mvp.md), [Rückverfolgbarkeit](testing.md#rückverfolgbarkeit) |
| Offline lesen | umgesetzt | US-30 |
| Suche (US-07, Should), nicht im MVP | umgesetzt am 21.12. (#268); Unit-Tests, kein E2E-Test, keine Zeitmessung | [testing.md](testing.md#rückverfolgbarkeit) |
| Hosting auf Azure | nicht erreicht (Quote 0); lokal lauffähig | [hosting.md](hosting.md), #27 |
| Rechtstexte | bewusst mit fiktiven Angaben | #36 |
| Gerätetest auf dem Smartphone | manuell ausprobiert, nicht protokolliert [Aussage des Teams] | [geraetetest.md](team/geraetetest.md) |
| Mutation Testing | geplant, nicht gemacht | [testing.md](testing.md) |

Über den Plan hinaus entstanden Branding, Avatare, Portionen und Zubereitungszeit sowie Rückgängig im Vorrat ([implementation.md](implementation.md#funktionen-über-den-mvp-umfang-hinaus)).
Azure scheiterte an der Quote, nicht an der AI; Rechtstexte lassen wir bewusst fiktiv, weil keine Veröffentlichung folgt.

## 8. Lessons Learned

1. **Prüfen setzt Sachkenntnis voraus.** Wir fanden die Fehler (K4, K5, Suche in der Doku) nur, weil wir das Produkt kennen. AI-Ergebnisse nehmen nur Personen ab, die den Gegenstand verstehen.
2. **Die Qualität der Tests ist die Qualität der Anforderungen.** Wo Anforderungen klar und prüfbar sind, arbeitet die AI stark (K3). Was nicht gefordert war (Randzustände, Optik), blieb trotz grüner Tests fehlerhaft (K5, K9). Mit mehr Requirements Engineering und früh festgehaltenen Randfällen wäre es nach unserem Eindruck deutlich schneller gegangen [Eindruck, nicht gemessen]. Ein Mensch testet zusätzlich wie ein Tester.
3. **Konventionen vorab festlegen.** Sprache, Stack und Struktur gehören in Auftrag, Projektregeln oder ADR (K4).
4. **Abnahme am sichtbaren Ergebnis, nicht an der Zusage.** Bild neben Bild, Abweichungen einzeln begründet (K9).
5. **Fakten an der Quelle prüfen.** Preise, Verfügbarkeit und Vertragsangaben nur an Originalquellen (K1).
6. **Testumfang gezielt wählen.** Wir würden Tests schlanker planen: pro Änderung die betroffenen Komponenten und ihre Schnittstellen prüfen, abgeschlossene Komponenten nicht bei jedem Lauf voll [Eindruck]. Viele Fehler, die ein Mensch sofort sah, fanden wir erst beim manuellen Ausprobieren, auch in frisch von der AI erzeugtem Stand [Eindruck]. Gestützt wird das teilweise durch die CI-Auswertung (Abschnitt 4): Ein großer Teil der roten Läufe war Pflege veralteter Tests nach Design- und Layoutänderungen. Die Laufzeit haben wir nicht ausgewertet; „viel Zeit“ bleibt ein Eindruck.
7. **Fehler einzeln melden und nachverfolgen.** Mehrere Fehler in einer Nachricht gehen unter (#243). Ein Fehler pro Meldung oder Issue, mit Rückbestätigung.

## 9. Reproduzierbarkeit und Grenzen dieser Auswertung

- Regeln für AI-Code: `AGENTS.md`; wiederkehrende Prompts: `.agents/skills/`; Tests: [testing.md](testing.md#tests-ausführen); Protokoll: [ai-protokoll.md](team/ai-protokoll.md).
- Die Prompts von K1, K3, K4, K5 und K9 sind nicht erhalten oder nur sinngemäß bekannt; den Frontend-Auftrag von K9 ging bei einer Migration verloren. Künftig sichern wir Aufträge und Chats.
- Zeit- und Kostenangaben sind Schätzungen; gemessen sind nur Repo- und CI-Zahlen.
- Die CI-Zahlen stammen vom 21.12.2026 (nur lesend per GitHub-API); die Testzahlen vom Lauf `50830516034`.
