# AI-Einsatz und Reflexion

**Kurzfassung:** AI hat Anforderungen erzeugt und geprüft (Phase 1), Architektur entworfen und auf Risiken geprüft (Phase 2) und das MVP umgesetzt (Phase 3). Phase 4 und 5: [testing.md](testing.md), [evaluation.md](evaluation.md).
Je Phase stehen unten Einsatz, ausgewählte Prompts, Ergebnis und was das Team korrigiert oder abgelehnt hat.
Entscheidungen trifft das Team; jeder Einsatz steht im [Protokoll](#protokoll).
Eine AI-Funktion in der App ist nicht vorgesehen.
**Werkzeuge:** Codex, Claude Sonnet 5.5, Opus 5.5, Haiku 5.5 (Chat und Claude Code), Fable 5.2 im Audit, Google Gemini für Logo-Entwürfe.

## Phase 1 · Anforderungen

**Einsatz 1 – Anforderungen generieren und strukturieren**
- Prompt: „Wir wollen eine Jausi app machen. Diese soll ein einfaches SemesterProjekt sein.“ Dazu Rezeptarchiv und Inventurliste als Must-haves.
- Prompt: „Kann man es nicht so festsetzen, dass immer Zutaten vorgeschlagen werden, die der Nutzer dokumentiert hat?“
- Ergebnis: Produktidee „Rezepte mit dem, was du daheim hast“, User Stories mit Akzeptanzkriterien, FR und NFR, MVP-Abgrenzung, Personas und Anwendungsfälle.

**Einsatz 2 – Anforderungen prüfen**
- Prompt: „Prüfe `requirements.md` und `mvp.md`.“ Mit einem zweiten Werkzeug als unabhängige Meinung.
- Prompt: „Kannst du die Requirements dir nochmal anschauen und nach professionellem Standard bewerten, als wärst du ein Senior Product Owner?“
- Ergebnis: uneinheitliche Begriffe (daraus das Glossar), zu viele Musts, zu große Stories, nicht messbare Kriterien, ungeklärte Sonderfälle. Details in [Befunde der AI-Prüfungen](#befunde-der-ai-prüfungen).

**Was das Team korrigiert oder abgelehnt hat**
- Die AI empfahl einen festen Zutatenkatalog mit rund 50 Zutaten. Der Nutzer wollte zuerst einen mitwachsenden Katalog und kehrte für den MVP zum festen Katalog zurück. Eigene Zutaten sind Should.
- Die ersten AI-Personas waren zu vage; daraus wurden drei ausführliche Personas.
- Der erste Vorschlag mit drei Anwendungsfällen ließ sieben Stories ohne Zuordnung; es wurden fünf Anwendungsfälle.
- Die AI nannte Akzeptanzkriterien „Szenario“ (BDD-Begriff) und setzte „Zutatenkatalog“ mit „Zutatenliste“ gleich. Der Nutzer bemerkte beides; alle 38 Kriterien wurden umbenannt.
- Die AI empfahl früh Technik und ein Grundgerüst. Das wurde zurückgenommen und als Projektregel festgehalten.
- Entscheidende Ideen kamen vom Team: zusammengesetzte Rezepte, Smartphone als Hauptgerät, Einkaufsliste zum Abhaken statt Einzelübernahme in den Vorrat (US-16, US-20).
- Nicht übernommen: Gespräche mit echten Nutzern. Das bleibt eine bekannte Lücke.

**Bewertung:** AI übersetzt eine grobe Idee schnell in prüfbare Anforderungen und findet Begriffsfehler zuverlässig.
Ein einzelner Durchgang reicht aber nicht: Das erste Developer-Review übersah bei US-11 denselben Formfehler, den es bei US-19 fand.
Die Zahlen im README stammen aus einer AI-Websuche ohne geöffnete Seiten; der Nutzer prüfte alle drei Quellen selbst.

## Phase 2 · Architektur und Design

**Einsatz:** Alternativen vorschlagen (Architekturvarianten, drei Stacks, Hosting-Optionen), Entwürfe erstellen ([Datenmodell](datenmodell.md), [API](api.md), Komponenten) und Schwachstellen suchen (Risiko-Review, Audit auf Over-Engineering, Gegen-Audit über Kreuz).

**Ausgewählte Prompts**
- „Schau dir vor allem die Kursvorgaben an – und was noch für Phase 2 aussteht“
- „Gerne in den verschachtelten Chats einen AUDIT starten oder an sich irgendwie eine Überprüfung.“

**Kritisch hinterfragte AI-Empfehlungen**

| AI-Empfehlung | Was daraus wurde | Wo |
| --- | --- | --- |
| PWA ohne Server, bevor die Kenntnisse des Teams bekannt waren; Server-Variante fehlte | Zurückgewiesen; Vergleich neu in drei Ebenen, Client-Server mit Konten vom Nutzer gewählt | [architecture.md](architecture.md#kritische-bewertung-der-ai-beiträge), [ADR-0002](adr/0002-architekturstil-client-server.md) |
| ASP.NET Core, obwohl niemand C# angegeben hatte | Spring Boot mit Vue nach den Kenntnissen des Teams | [ADR-0003](adr/0003-technologie-stack.md#kritische-prüfung-der-ai-empfehlung) |
| Preise und Angebote beim Hosting | Sechs Aussagen widerlegt oder korrigiert, darunter eine erfundene Behauptung | [hosting.md](hosting.md#kritische-prüfung-der-ai-empfehlungen) |
| Mehrere Technik-ADRs, eigene Infrastruktur | Ein ADR-0003; Leitlinie „bewusst einfach“ | [architecture.md](architecture.md#leitlinie-bewusst-einfach) |
| Modulregel „kein Modul liest Tabellen eines anderen“ | Im Gegen-Audit als zu streng befunden, gelockert | [architecture.md](architecture.md#komponenten-und-verantwortlichkeiten) |
| Angemeldet bleiben bis zur Abmeldung | Von Roger auf 30 Minuten nach der letzten Nutzung festgelegt | [teamfragen.md](team/teamfragen.md) |
| Offline erst nach dem MVP umsetzen | Roger übernahm Manuels Offline-Vorschlag ohne Installation; die AI schlug dafür Matching nur in der Web-App vor (ADR-0005) | [teamfragen.md](team/teamfragen.md#entschieden) |

**Weitere Befunde:** Das Gegen-Audit fand fünf mittlere Befunde, darunter Sitzungen nach der Kontolöschung; alle korrigiert.
Ein Impressum mit erfundener Firma lehnte die AI selbst ab; stattdessen entstand ein Entwurf mit Platzhaltern.
Später ließ Roger fiktive Angaben einsetzen (T13).

**Bewertung:** AI schlägt Architektur bereitwillig vor, kennt aber weder die Kenntnisse des Teams noch verlässliche Preise.
Brauchbar wurden die Ergebnisse erst durch Prüfung gegen Kursvorgaben, Anforderungen und Anbieterseiten und durch eine zweite, gegenprüfende Sitzung.

## Phase 3 · Implementierung

| Einsatz | Werkzeug | Ergebnis | Korrektur durch Mensch oder Prüfung |
| --- | --- | --- | --- |
| Grundgerüst generieren: Spring Boot, Vue, reproduzierbare Builds, Azure-Release-Vorbereitung | Codex, auf Manuels ausdrücklichen Auftrag | Ausführbares Grundgerüst mit Dummy-Frontend und vorab formulierten Prüfungen | TypeScript-Konfiguration wegen vue-tsc-Inkompatibilität korrigiert; auf Wunsch nvm-Anleitung, Versionsdateien und Windows-taugliche Startbefehle ergänzt |
| Werkzeug zur Konsistenzprüfung schreiben | Claude Code | `scripts/check-docs.py` ersetzt händische Prüfungen | Fehltreffer „Tag“ als Kalendertag ausgenommen; die erste Redocly-Version war am selben Tag veröffentlicht und wurde durch eine ältere ersetzt |
| Matching-Funktion generieren (#25), Tests und Code in zwei getrennten Durchgängen | Claude Code, zwei getrennte Durchgänge | 13 Fälle aus `data/test/matching-cases.csv` als Tests (rote Phase), danach die reine Funktion (grüne Phase) | Das Lesen der CSV mit Node `fs` scheiterte an der Typprüfung und wurde durch einen Vite-Import ersetzt; die Funktion bestand alle Tests im ersten Anlauf |
| Refactoring auf englische Namen (ADR-0006) | Claude Code | Matching-Modul mit englischen Bezeichnern, gleiches Verhalten | Die Matching-Tests sicherten das Refactoring ab; der einzige Fehler war der verschobene CSV-Pfad, keine Assertion schlug fehl |
| Bezeichner im Code: die AI übernahm die deutschen Fachbegriffe aus Doku und API-Vertrag (`berechneMatching`, `/api/vorrat`), ohne die Sprache im Code zu klären | Claude, Codex | Deutscher Vertrag, deutsche Pakete und Funktionen in den ersten Branches | **Roger fiel die Diskrepanz am 02.12.2026 auf.** Entscheidung: Code und Kommentare englisch, Oberfläche über Sprachdateien mehrsprachig vorbereitet ([ADR-0006](adr/0006-sprache-im-code-und-mehrsprachigkeit.md)); Vertrag und Pakete vor dem Merge umbenannt |
| Fundament und erste Stories umsetzen (#16, #24, #26, #4, #14) | Claude Code, Tests und Umsetzung je Story getrennt | Persistenz, Frontend-Gerüst mit Sprachdateien, Anmeldung, Zutatenvorschläge, Datenschutzseiten | Vor dem Push geprüft: `v-show` verstieß gegen die CSP und wurde ersetzt, eine zu kurze Sitzungsspalte für E-Mails wurde als Fehler #34 erfasst, erfundene Angaben in den Rechtstexten wurden ausgeschlossen (#36) |
| Fachfunktionen (#41–#51) | Claude Code, Tests und Code getrennt | Must-Stories | Reviews fanden etwa eine umgehbare Login-Sperre, siehe [gefundene Fehler](testing.md#gefundene-fehler) |
| Grenze der AI-Prüfungen: Angemeldete sahen „Anmelden“ und „Konto anlegen“ in der Navigation, etwa offline oder bei Serverfehlern | Claude Code (Tests, Reviews, Audit mit zweitem Modell); UX-Review mit AI | Unit-, E2E- und Barrierefreiheitstests grün, Code-Reviews und Audit ohne Befund dazu. Erst das UX-Review, ebenfalls AI, nannte es als einen von 20 Befunden, aber nur für offline und Serverfehler. | **Roger kritisierte am 03.12.2026 in der App, dass „Konto anlegen“ für Angemeldete keinen Sinn ergibt.** Ursache: Der Zustand „unbekannt“ galt als abgemeldet. Lehre: Tests prüfen nur, was jemand vorher formuliert hat; ein Mensch muss die App ansehen. |

Regeln für AI-Code stehen in AGENTS.md.

## Befunde der AI-Prüfungen

Befunde der Prüfungen vom 14.10., 07.11. und 09.11.2026 und ihre Umsetzung.

| Befund | Umsetzung |
| --- | --- |
| Suche war Must, obwohl der Kernablauf über das Rezeptarchiv möglich ist. | Auf Should gesetzt, MVP angepasst (US-07, FR-04). |
| Produktabnahme und Phase-1-Abschluss waren vermischt. | Eigene Definition of Done für die Spezifikation. |
| Technische Vorbereitung wurde zu früh empfohlen. | Auf Phase 2 verschoben. |
| Ein fester Zutatenkatalog begrenzt die erfassbaren Lebensmittel. | Nach einem Zwischenstand mit mitwachsendem Katalog gilt im MVP der feste Katalog. Die Begrenzung ist als Einschränkung dokumentiert; eigene Zutaten sind Should (US-17, US-18). |
| Die Leistungsgrenze war ein AI-Vorschlag ohne Teamvalidierung. | Aufgeteilt in drei Should-NFRs mit gemeinsamem Referenzdatensatz; vom Team bestätigt (NFR-02, NFR-07, NFR-08). |
| Externe Abhängigkeiten und Kosten fehlten. | Der MVP braucht keine externen APIs oder kostenpflichtigen Dienste. |
| Unklare Texte, inkonsistente Begriffe. | AI- und manuelles Review; Glossar ergänzt. |

## Skills

Bewährte Prompts für wiederkehrende Aufgaben liegen als Skills unter [`.agents/skills/`](../.agents/skills/): [Anforderungen prüfen](../.agents/skills/anforderungen-pruefen/SKILL.md), [Dokumentation auf Konsistenz prüfen](../.agents/skills/doku-konsistenz/SKILL.md) und [ADR anlegen](../.agents/skills/adr-anlegen/SKILL.md).
Sie sind Vorschläge und werden wie Code über Änderungen im Repository verbessert.

## Protokoll

Jeder AI-Einsatz mit Datum, Werkzeug, Aufgabe und menschlicher Entscheidung steht im [AI-Protokoll](team/ai-protokoll.md).
