# AI-Code-Review

**Kurzfassung:** Systematischer AI-Code-Review des Stands `main` nach den fünf Kurspunkten der Phase 4.
Jeder Fund wurde am Code nachgeprüft und als echt, falsch (AI-Fehlbefund) oder irrelevant bewertet.
Ergebnis: kein Logikfehler im Kernablauf, zwei Sicherheitsfunde, sonst vor allem toter und doppelter Code.
Frühere Review-Funde stehen in [Gefundene Fehler](testing.md#gefundene-fehler) und [Befunde der AI-Prüfungen](ai-usage.md#befunde-der-ai-prüfungen).

## Methode

| Punkt | Angabe |
| --- | --- |
| Modell | Claude Opus 5.5 in Claude Code |
| Datum, Stand | 10.12.2026, Commit `15333b6` auf `main` |
| Geprüft | `backend/src/main`, `frontend/src` ohne Tests, `api/openapi.yaml` |
| Prompt | „Systematischer Code-Review des aktuellen `main` nach den fünf Kurspunkten. Jeden Fund mit Datei und Zeile; vor der Bewertung am Code oder mit einem Test nachprüfen.“ |
| Checkliste | 1. Bugs und Logikfehler · 2. Fehlerbehandlung und Eingabevalidierung · 3. Sicherheit · 4. Codequalität und Wartbarkeit · 5. Unnötige Komplexität und Duplikate |
| Nachprüfung | Code gelesen, Vertrag verglichen; auf diesem Stand 514 Frontend- und 256 Backend-Tests grün; Bibliotheksverhalten mit `javap` geprüft |

**Unabhängigkeit:** Die Prüfung startete ohne Kontext aus der Umsetzung.
Laut [AI-Protokoll](team/ai-protokoll.md) hat dasselbe Modell aber an Teilen dieses Codes mitgeschrieben.
Die Unabhängigkeit ist deshalb eingeschränkt; ein Review durch ein anderes Modell oder einen Menschen bleibt sinnvoll.

**Bewertung:** echt = trifft zu und lohnt eine Änderung · falsch = trifft nicht zu · irrelevant = trifft zu, ist aber bewusst so oder ohne Folge.
Schwere: hoch, mittel, niedrig.

## Funde

### 1. Bugs und Logikfehler

| Nr | Fund | Ort | Bewertung | Begründung | Folge |
| --- | --- | --- | --- | --- | --- |
| B1 | Statischer `Collator` sei nicht threadsicher | `RecipeService.java:30` | falsch | `RuleBasedCollator.compare` ist `synchronized` (mit `javap` geprüft). | – |
| B2 | `names.get(...)` könne `null` liefern, das Sortieren werfe dann | `RecipeService.java:210` | falsch | Fremdschlüssel auf `ingredient`; der Katalog ändert sich nur über Migrationen. | – |
| B3 | Gleichzeitiges Hinzufügen zum Vorrat erzeuge Duplikate | `PantryService.java:42` | falsch | `insert … on conflict do nothing` auf dem Primärschlüssel; `PantryConcurrencyTest` deckt es ab. | – |
| B4 | Leere Suche sortiert in der Datenbank, gefüllte Suche mit deutschem Collator | `IngredientCatalog.java:30` | irrelevant | Die Web-App sendet nie eine leere Suche; nur der Vertrag ist betroffen. | – |

### 2. Fehlerbehandlung und Eingabevalidierung

| Nr | Fund | Ort | Bewertung | Begründung | Folge |
| --- | --- | --- | --- | --- | --- |
| V1 | Login ohne Bean Validation | `AccountController.java:93` | falsch | Gewollt: Der Vertrag verlangt 401 statt 400, damit nichts über Konten verraten wird. | – |
| V2 | Rezeptname wird vor `strip()` und in UTF-16-Einheiten gezählt | `RecipeService.java:119` | irrelevant | Deckt sich mit `maxLength` im Vertrag und `maxlength` im Formular; Abweichung nur bei Emojis. | – |
| V3 | Ändern der Menge löscht den Fehler am Feld „Zutaten“ nicht | `useRecipeForm.ts:195` | irrelevant | `maxlength="50"` im Formular verhindert den Fehler TOO_LONG. | – |
| V4 | 405 und 415 antworten mit Code VALIDATION | `ApiExceptionHandler.java:79` | irrelevant | Bewusst und kommentiert; der Vertrag kennt keinen eigenen Code. | bewusst akzeptiert |

### 3. Sicherheit

| Nr | Fund | Ort | Bewertung | Schwere | Begründung | Folge |
| --- | --- | --- | --- | --- | --- | --- |
| S1 | Sicherheitsfund, intern gemeldet | – | echt | mittel | Details bewusst nicht in diesem öffentlichen Repository. | intern an das Team gemeldet; Stand der Behebung hier nicht dokumentiert |
| S2 | XSS durch `v-html` auf den Rechtsseiten | `PrivacyPage.vue:14`, `ImprintPage.vue:14` | falsch | – | Quelle sind mitgelieferte Dateien; `renderLegal` maskiert HTML und erlaubt nur http(s)- und mailto-Links. | – |
| S3 | Offene Weiterleitung über `returnTo` | `returnTo.ts:9` | falsch | – | Nur Pfade derselben Herkunft; `//`, Backslash und fremde Origins werden abgelehnt. | – |
| S4 | CSRF-Cookie ohne HttpOnly | `SecurityConfiguration.java:77` | falsch | – | SPA-Muster aus der Spring-Doku; die Web-App muss das Token lesen. | – |
| S5 | SQL aus Zeichenketten zusammengesetzt | `TestDataLoader.java:70` | falsch | – | Tabellennamen sind Konstanten; nur in der Entwicklungsumgebung (`dev`). | – |
| S6 | Passwort-Hash im Code | `TestDataLoader.java:31` | falsch | – | Absichtlich ungültiger Hash; mit dem Testkonto kann sich niemand anmelden. | – |
| S7 | Client-Adresse fälschbar, gezieltes Aussperren, voller Speicher sperrt neue Logins | `application.yml:18`, `LoginAttempts.java:27` | irrelevant | – | Bewusst akzeptiert in [ADR-0007](adr/0007-login-sperre.md). | bewusst akzeptiert |
| S8 | 409 bei der Registrierung verrät bestehende Konten | `AccountController.java:56` | irrelevant | – | Bewusst akzeptiert, verlangt von US-23 AK 2 ([api.md](api.md)). | bewusst akzeptiert |
| S9 | Die Begrenzung der Registrierungen je Client-Adresse vertraut weitergeleiteten Adress-Kopfzeilen | – | echt | mittel | Schwächt die Begrenzung je Adresse ab; die Gesamtgrenze bleibt wirksam. | [#190](https://github.com/NeloBorcram/Jausi/issues/190) |

### 4. Codequalität und Wartbarkeit

| Nr | Fund | Ort | Bewertung | Schwere | Begründung | Folge |
| --- | --- | --- | --- | --- | --- | --- |
| Q1 | Composable `useRecipeArchive()` wird von keiner Seite genutzt; das Archiv lädt `useArchiveMatching` | `useRecipeArchive.ts:36` | echt | mittel | Seine Tests zählten in der [Rückverfolgbarkeit](testing.md#rückverfolgbarkeit) für US-05, prüften aber nicht den laufenden Code. | behoben (#184) |
| Q2 | Ungenutzte Methoden `contains` und `existsByAccountIdAndIngredientId` | `IngredientCatalog.java:72`, `PantryItemRepository.java:12` | echt | niedrig | Weder Code noch Tests rufen sie auf. | behoben ([#184](https://github.com/NeloBorcram/Jausi/issues/184)) |
| Q3 | Archiv wird in SQL sortiert und danach in Java neu sortiert | `RecipeRepository.java:16`, `RecipeService.java:52` | echt | niedrig | Doppelte Arbeit; der Methodenname verspricht eine Reihenfolge, die nicht gilt. | behoben ([#184](https://github.com/NeloBorcram/Jausi/issues/184)) |

### 5. Unnötige Komplexität und Duplikate

| Nr | Fund | Ort | Bewertung | Schwere | Begründung | Folge |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | Rezeptseite lädt dasselbe Rezept zweimal | `RecipePage.vue:47`, `useRecipeDetail.ts:33`, `useMatching.ts:91` | echt | niedrig | Zwei gleiche Anfragen; offline zwei getrennte Ausweichpfade für dieselben Daten. | behoben ([#184](https://github.com/NeloBorcram/Jausi/issues/184)) |
| D2 | Formular doppelt in Anlegen- und Bearbeiten-Seite | `RecipeCreatePage.vue:45`, `RecipeEditPage.vue:86` | echt | niedrig | Rund 80 gleiche Zeilen; eine Änderung muss zweimal erfolgen. | [#185](https://github.com/NeloBorcram/Jausi/issues/185) |
| D3 | Fehlerumwandlung doppelt, mit überflüssiger Prüfung `kind === "offline"` | `failure.ts:11` | echt | niedrig | `isUnreachable` deckt „offline“ bereits ab. | behoben ([#184](https://github.com/NeloBorcram/Jausi/issues/184)) |
| D4 | Längengrenzen von E-Mail und Passwort doppelt | `AccountController.java:40`, `:104`, `:158` | echt | niedrig | Konstanten und Annotationen getrennt gepflegt; Werte können auseinanderlaufen. | behoben ([#184](https://github.com/NeloBorcram/Jausi/issues/184)) |
| D5 | Filter „nur vollständige“ baut künstliche Matching-Ergebnisse | `useMatching.ts:148` | echt | niedrig | Ein direkter Filter auf `missingCount === 0` genügt. | behoben ([#184](https://github.com/NeloBorcram/Jausi/issues/184)) |
| D6 | Sitzungsprüfung im Rezeptformular mit vier verzahnten Zuständen | `useRecipeForm.ts:90`, `:222`, `:293` | echt | mittel | Schwer nachvollziehbar; ein eigenes Composable mit Zustandsdiagramm würde helfen. | [#185](https://github.com/NeloBorcram/Jausi/issues/185) |
| D7 | Eigener CSV-Parser und Markdown-Renderer statt Bibliothek | `TestDataLoader.java`, `legal/index.ts:78` | irrelevant | – | Klein, getestet; spart Abhängigkeiten nach den Regeln in AGENTS.md. | bewusst akzeptiert |

### 6. Zweiter Durchgang Backend (13.12.2026)

| Fund | Bewertung | Folge |
| --- | --- | --- |
| Voller Speicher der Login-Sperre durch einen einzelnen Client | irrelevant | bewusst akzeptiert, [ADR-0007](adr/0007-login-sperre.md) |
| Grund `INVALID` beim Avatar fehlte im Vertrag | echt, niedrig | behoben in `openapi.yaml` |
| Avatar-Liste dreifach gepflegt | echt, niedrig | `AccountAvatarsTest` prüft sie gegeneinander |
| Ungenutzte Methode `suggest(String)` | echt, niedrig | entfernt |
| Katalog nicht zwischengespeichert, Konto-Abfrage je Anfrage | irrelevant | Datenmenge zu klein |
| BCrypt innerhalb der Transaktion bei der Registrierung | irrelevant | kurze Blockade, kein Fehler |
| Login-Sperre aufwendig zu warten | irrelevant | bewusst akzeptiert; Tests sichern sie |

### 7. Durchgang Duplikate (13.12.2026)

Geprüft wurden Backend, Frontend, Tests, `scripts/` und `infra/`; zuerst nur lesend, danach bereinigt. Der Durchgang ersetzt nicht die Checkliste oben, sondern vertieft Punkt 5.

| Fund | Bewertung | Folge |
| --- | --- | --- |
| Konstanten und Rundung der Wartezeit doppelt in Login-Sperre und Registrierungsgrenze | echt, niedrig | gemeinsame Klasse `RateLimits` |
| Vorrat laden mit Offline-Kopie in drei Stellen | echt, niedrig | `loadPantry()` |
| Vier Backend-Tests bauten HTTP-Anfragen von Hand, obwohl `ApiClient` den Header kann | echt, niedrig | ersetzt, `MutableClock` nach `support/` |
| E2E-Helfer (`xsrf`, `createRecipe`, `mainNav`, `waitForServiceWorker`) in bis zu neun Specs kopiert | echt, niedrig | nach `helpers.ts` |
| Formular-Limits als feste Zahlen in den Vorlagen; `FIGURES.name` ungenutzt; Visually-hidden-CSS mehrfach | echt, niedrig | Konstanten, Feld entfernt, globale Klasse |
| Sortierung je Schicht anders (Datenbank, Java-Collator, `localeCompare`); der Vorrat sortierte nach dem Hinzufügen fest deutsch | echt, niedrig | Vorrat behoben; Rest akzeptiert, weil Rezeptnamen freier Text sind und die Unterschiede klein bleiben |
| Gleiche Texte unter mehreren i18n-Schlüsseln; Login- und Registrierungsseite ähnlich | irrelevant | bewusst akzeptiert |

Tests wurden dabei nicht abgeschwächt: Verschoben wurden nur Hilfsfunktionen, die Prüfungen blieben gleich.

## Zusammenfassung

| Bewertung | Anzahl |
| --- | --- |
| echt | 11 (davon 4 mittel, 7 niedrig) |
| falsch | 9 |
| irrelevant | 7 |

**Folge:** Für die echten Funde sind Issues angelegt, siehe Spalte „Folge“; keiner wurde im Review still behoben.

**Kritische Bewertung:** Ein Drittel der Kandidaten waren AI-Fehlbefunde.
Typisch waren Muster ohne Kontext: `v-html`, Cookie ohne HttpOnly, zusammengesetztes SQL, ein Hash im Code.
Jeder davon hielt der Prüfung am Code nicht stand.
Ohne Nachprüfung wären daraus unnötige Änderungen entstanden.
Den wertvollsten Fund (Q1) lieferte nicht eine Code-Regel, sondern der Abgleich mit der Testdoku.
