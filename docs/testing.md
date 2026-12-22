# Qualitätssicherung und Tests

**Kurzfassung:** Jausi wird auf drei Ebenen getestet: Unit-Tests im Frontend, API-Integrationstests im Backend, E2E-Tests im Browser.
Die CI führt alle Ebenen bei jedem Pull Request aus. Gerätetest und Mutation Testing waren vorgesehen, sind in Phase 4 nicht verlangt und wurden nicht protokolliert durchgeführt. Die App wurde nur informell auf einem Handy im privaten Netz (Tailscale) ausprobiert, ohne Messwerte; Ausbau möglich.

## Teststrategie und Testpyramide

| Ebene | Werkzeug | Gegenstand | Ort |
| --- | --- | --- | --- |
| Unit | Vitest | Matching als reine Funktion; Composables (Zustand, Fehler, Offline) mit gestubbtem `fetch` | `frontend/src/**/*.test.ts` |
| Integration | JUnit 5, Spring Boot Test, Testcontainers | Ganze Anwendung auf Zufallsport, echte HTTP-Aufrufe, PostgreSQL 17.7 im Container | `backend/src/test/java` |
| E2E | Playwright, axe-core | Gepackte App mit Datenbank, Chromium mit 360 px Breite | `frontend/e2e` |

### Tests aus Akzeptanzkriterien ableiten

1. Jedes Akzeptanzkriterium (AK) in [requirements.md](requirements.md) wird mindestens ein Testfall, möglichst weit unten.
2. Tests entstehen vor dem Code und schlagen zuerst fehl.
3. Testnamen nennen Story und AK.
4. Die [Rückverfolgbarkeit](#rückverfolgbarkeit) ordnet jedes AK seinen Tests zu.

Testdaten stammen aus `data/test/`, das Matching nutzt `matching-cases.csv`.

**Backend ohne isolierte Unit-Tests:** Seine Regeln stecken in Datenbank-Constraints und Sicherheitskonfiguration, die nur Tests über HTTP erreichen.

### AI-erzeugte Tests und unabhängige Prüfung

Claude Code erzeugte die Tests je Story aus den Akzeptanzkriterien, in einem eigenen Durchgang vor dem Code ([ai-usage.md](ai-usage.md)). So wiederholen sie keine Annahmen des Codes. Review und Audit liefen mit eigenem Kontext, teils mit zweitem Modell ([Gefundene Fehler](#gefundene-fehler)). Grenzen: [Fehlerhafte AI-Ergebnisse](#fehlerhafte-ai-ergebnisse).

### Tests ausführen

```bash
cd frontend && npm ci && npm run format:check && npm run lint && npm run test:coverage
cd ../backend && bash mvnw verify   # braucht Docker; Windows: .\mvnw.cmd verify
bash mvnw spotless:apply   # Java-Formatierung beheben
```

E2E: die App mit Datenbank starten ([implementation.md](implementation.md#datenbank)), dann in `frontend/` `npx playwright install chromium` und `npm run test:e2e`. Eine andere Adresse als Port 8080 setzt `E2E_BASE_URL`.

## Qualitäts-Gates in der CI

Workflow [app-ci.yml](../.github/workflows/app-ci.yml), bei Pull Requests und auf `main` nur für den geänderten Teil. E2E laufen im Release-Test per Knopfdruck.

| Gate | Wo | Schwelle | Status |
| --- | --- | --- | --- |
| Formatierung (Prettier, Spotless) | „Frontend“, „Backend“ | keine Abweichung | aktiv |
| ESLint (Vue, TypeScript) | „Frontend“ | keine Fehler | aktiv |
| Typprüfung (`vue-tsc`) | Frontend-Build | keine Fehler | aktiv |
| Vitest mit Coverage | „Frontend“ | alle Tests grün, mindestens 80 % Zeilen | aktiv |
| JUnit-Tests, JaCoCo | `./mvnw verify` | alle Tests grün, mindestens 80 % Zeilen | aktiv |
| E2E mit Playwright | Release-Test | alle Tests grün, bei Fehler ein Wiederholungslauf | aktiv |
| Barrierefreiheit (axe) | Teil der E2E-Tests | keine Verstöße der Stufe serious oder critical | aktiv |
| Dokumentationsprüfung | eigener Workflow | Links, Budgets, Begriffe | aktiv |
| Mutation Testing | – | – | nicht durchgeführt |
| Zeitmessung NFR-02, NFR-07 | Vitest- und JUnit-Test | höchstens 1 s je Lauf bzw. Anfrage | aktiv |

## Rückverfolgbarkeit

✅ automatisiert · 🟡 teilweise · ⏳ offen. „BE“ ist die Testklasse im Backend, „FE“ die Datei in `frontend/src`, „E2E“ die Datei in `frontend/e2e`.

| Story | AK | Tests | Status |
| --- | --- | --- | --- |
| US-01 Zutat hinzufügen | 1–3 | BE `PantryTest.us01*`; FE `pantry/usePantry.test.ts`; E2E `pantry.spec`, `ux-forms.spec`, `ux-pantry.spec` | ✅ |
| US-02 Vorrat anzeigen | 1–2 | BE `PantryTest.us02*`; FE `usePantry.test.ts`; E2E `acceptance.spec` › US-02 AK 2, `ux-pantry.spec`, `ux-status.spec` | ✅ |
| US-03 Zutat entfernen | 1–2 | BE `PantryTest.us03*`, `RecipePantryIndependenceTest`; FE `usePantry.test.ts`; E2E `acceptance.spec` › US-03 AK 2, `ux-pantry.spec` | ✅ |
| US-13 Zutatenvorschläge | 1–4 | BE `IngredientSuggestionTest.ak1…, ak3…, ak4…`; FE `components/useIngredientSuggestions.test.ts` (AK 2 nur FE); E2E `ux-forms.spec` › Enter | ✅ |
| US-04 Rezept anlegen | 1–4 | BE `RecipeCreateTest.ak1…ak4`; FE `recipes/useRecipeForm.test.ts`; E2E `recipes.spec`, `ux-forms.spec` | ✅ |
| US-05 Archiv, Rezept öffnen | 1–3 | BE `RecipeArchiveTest`; FE `useMatching.test.ts`, `useRecipeDetail.test.ts`; E2E `acceptance.spec` › US-05 AK 3, `ux-matching.spec`, `ux-status.spec` | ✅ |
| US-06 Rezept bearbeiten | 1–3 | BE `RecipeEditTest`; FE `useRecipeForm.test.ts`; E2E `recipes.spec` | ✅ |
| US-19 Rezept löschen | 1–3 | BE `RecipeDeleteTest`; FE `useRecipeDetail.test.ts`; E2E `acceptance.spec` › US-19 AK 1, `ux-matching.spec` | ✅ |
| US-07 Rezepte suchen | 1–2 | FE `recipes/searchRecipes.test.ts` (Groß-/Kleinschreibung, kein Treffer), Suchtexte in `pages/listPages.test.ts`; kein E2E-Test des Suchfelds | 🟡 |
| US-32 Ungespeicherte Änderungen | 1 | FE `recipes/useRecipeFormUx.test.ts`; E2E `ux-forms.spec` | ✅ |
| US-08 Passende Rezepte | 1–3 | FE `matching/matching.test.ts` (13 CSV-Fälle), `useMatching.test.ts`; E2E `matching.spec` › US-08 AK 1 und AK 3, `ux-matching.spec` | ✅ |
| US-09 Fehlende Zutaten | 1–3 | FE `matching.test.ts`, `useMatching.test.ts`; E2E `offline.spec` › AK 1 prüft „alles da“ und „1 fehlt“ im Archiv; `ux-matching.spec` (AK 1–3) | ✅ |
| US-23 Konto anlegen | 1–3 | BE `AccountRegistrationTest`; FE `account/useSession.test.ts`; E2E `pantry.spec` | ✅ |
| US-24 Anmelden, abmelden | 1–4 | BE `SessionTest` (30 Minuten Inaktivität), `SessionCookie*Test`, `AccountIsolationTest`; FE `useSession.test.ts`; E2E `account.spec`, `acceptance.spec` › US-24 AK 1 (zweiter Browserkontext), `ux-nav.spec`, `ux-status.spec` | ✅ |
| US-26 Konto löschen | 1–3 | BE `AccountDeletionTest`; FE `account/useAccountDeletion.test.ts`; E2E `account.spec` › account deletion | ✅ |
| US-31 Datenschutz, Impressum | 1–3 | FE `legal/legal.test.ts`, `pages/legal/legalPages.test.ts`; AK 3 nur teilweise: Kontaktangaben sind fiktiv, die App ist nicht gehostet (#36) | 🟡 |
| US-30 Offline lesen | 1–3 | FE `offline/offline{Fallback,Cache,Rules,Recheck,Writes}.test.ts` (Kopie, nur lesen, Löschen beim Abmelden, 7 Tage Höchstalter, Serverprüfung); E2E `offline.spec` (AK 1–3), `ux-status.spec`, `offline-{badge,writes,review}.spec` | ✅ |

| NFR | Prüfung | Status |
| --- | --- | --- |
| NFR-01 360 px | E2E mit 360 px Breite; `ux-layout.spec` (kein horizontales Scrollen, Ziele ≥ 44 px), `ux-nav.spec`, `app-shell.spec`; kein Test auf echten Geräten | 🟡 |
| NFR-02 Matching ≤ 1 s | FE `matching/matching.performance.test.ts`: Maximum weit unter 1 s auf dem Entwicklungsrechner, nicht Testgerät | 🟡 |
| NFR-03 Daten bleiben erhalten | BE `PersistenceTest`, `PantryTest.us01Ak3…`; E2E Zweitkontext und Neuladen; kein Neustart-Test | 🟡 |
| NFR-04 Fehlermeldungen | BE `…ak2_*` (Feld im Fehler); FE Offline-Tests je Composable, `api/client.test.ts`; E2E Löschabfrage | 🟡 |
| NFR-05 Matching ohne Oberfläche | FE `matching.test.ts`: vollständig, teilweise, fehlend, leerer Vorrat | ✅ |
| NFR-06 Datenschutz | BE `passwordIsStoredOnlyAsHash`, `sessionCookieIsHttpOnlyAndSameSiteLax`, `*IsolationTest`, `SecurityRulesTest`; EU-Hosting und Verschlüsselung nicht testbar in der CI | 🟡 |
| NFR-07 Vorschläge ≤ 1 s | BE `IngredientSuggestionPerformanceTest`: Maximum weit unter 1 s, nur Server, nicht Testgerät | 🟡 |
| NFR-08 Suche ≤ 1 s | Suche läuft im Browser über die geladene Liste (`searchRecipes.ts`); keine Zeitmessung | ⏳ |
| NFR-09 Offline lesbar | wie US-30; Serverausfall (502–504) in `offlineRules.test.ts`; E2E nur mit getrennter Verbindung | ✅ |
| NFR-10 Kontrast, Schrift | E2E `accessibility.spec` (axe, WCAG 2 A und AA), `ux-layout.spec` (Schrift ≥ 16 px); nicht auf dem Testgerät | 🟡 |

Zusätzliche Tests, die keiner Story gehören:

| Thema | Tests |
| --- | --- |
| Fremdzugriff, CSRF, fehlende Anmeldung | BE `SecurityRulesTest`, `*IsolationTest`, eigene Tests ohne CSRF-Token für Vorrat, Rezept löschen und Konto löschen |
| Login-Sperre (#46, [ADR-0007](adr/0007-login-sperre.md)) | BE `Login*Test` (7 Klassen, 30 gleichzeitige Versuche in `LoginLimitsTest`); FE `account/loginThrottle.test.ts`; Löschen: `AccountDeletionThrottlingTest` |
| Längengrenzen E-Mail und Passwort (#34) | BE `AccountLimitsTest`, `AccountDeletionLimitsTest`, `LegacyPasswordDeletionTest` |
| Längengrenzen Rezept (T14) | BE `RecipeLimitsTest`; FE `recipes/recipeLimits.test.ts` |
| Fehlerformat, ungültige Pfadvariablen | BE `UnexpectedErrorTest`, `PathVariableErrorTest` |
| Gleichzeitiges Hinzufügen zum Vorrat | BE `PantryConcurrencyTest` |
| Modulregel | BE `ArchitectureRulesTest` |

## Messwerte

Stand: `main` bei `3c0f848`, 21.12.2026, App-CI-Lauf 50830516034 (E2E: Summe der Shards).

| Suite | Tests | Zeilenabdeckung |
| --- | --- | --- |
| Frontend (Vitest) | 910 | 81,5 % |
| Backend (JUnit, JaCoCo) | 324 | nicht erfasst (Schwelle 80 % erfüllt) |
| E2E (Playwright) | 1050 | nicht gemessen |

Abdeckung ersetzt nicht die Rückverfolgbarkeit.

## Gefundene Fehler

| Befund | Gefunden durch | Status |
| --- | --- | --- |
| Zehn Befunde, u. a. Offline-Kopie zwischen Konten, N+1 | Audit, zweites Modell | behoben (#59, #61), Restrisiko in ADR-0005 |
| Direktaufruf von `/register` leitete auf `/login` | E2E-Test (zuerst `test.fixme`) | behoben (#50), Test aktiv |
| Zu lange E-Mail-Adresse: 500 statt 400 | Review | behoben (#46) |
| Login-Sperre umgehbar, Speicher füllbar | Review | behoben (#46, #51) |
| Fehlende Rezept-Längengrenzen, doppeltes Hinzufügen zum Vorrat, 500 bei ungültigen Pfadvariablen | Review | behoben (#51) |
| Leere Archivliste bei Ladefehlern, 401 ohne lokales Abmelden, 403 bei erneuter Anmeldung | Review | behoben |
| Gleichzeitige Registrierung derselben E-Mail: 500 statt 409 | Review | behoben, `AccountRegistrationConcurrencyTest` |
| Veralteter Vorschlag bei Enter, falsches Rückgängig, leere Navigation bei unbekannter Sitzung | Review | behoben (#70–#72), E2E `ux-*` |
| Ausnahme bei Antwort ohne JSON, überschriebene lokale Kopie | Review | behoben |
| Kopfzeile offline unruhig | Probelauf | behoben (#159, #160) |
| Offline-Hinweis ohne Namen für Hilfstechnik, „Stand …“ fehlte | Review | behoben (#164), E2E `offline-popover-a11y.spec` |
| Kopfzeile am Handy offline instabil | UX-Prüfung | behoben (#165), E2E `offline-header-layout.spec` |

## Fehlerhafte AI-Ergebnisse

| Fall | Ursache | Gegenmaßnahme |
| --- | --- | --- |
| Offline-Tests kippten nach 7 Tagen, CI rot | feste Testdaten | feste Uhr (#169) |
| Falsche Navigation, Tests grün | Tests prüfen nur Formuliertes | [Mensch prüft die App](ai-usage.md) |
| Falsche Hosting-Aussagen | veraltetes Wissen | [Quellen geprüft](hosting.md#kritische-prüfung-der-ai-empfehlungen) |

## AI-Code-Review

Systematischer Review von `main` nach den fünf Kurspunkten (Bugs, Fehlerbehandlung und Validierung, Sicherheit, Wartbarkeit, Komplexität und Duplikate): [ai-code-review.md](ai-code-review.md).
Jeder Fund ist nachgeprüft und als echt (11), falsch (9) oder irrelevant (7) bewertet; die Folge steht je Fund in der Tabelle.
Die AI-Fehlbefunde sind ausdrücklich aufgeführt.

## Bewertete offene Befunde

| Befund | Bewertung |
| --- | --- |
| Gezieltes Aussperren eines Kontos über die Login-Sperre (#80) | für den MVP akzeptiert ([ADR-0007](adr/0007-login-sperre.md)), Lösung geplant |
| Serverausfall erst bei der nächsten Anfrage erkannt (#161) | behoben mit regelmäßiger Prüfung (#188) |
| Registrierungsbegrenzung | [AI-Code-Review, S9](ai-code-review.md#3-sicherheit) |

## Offene Punkte

- Als Ausbau: Gerätetest und Messung von NFR-01, NFR-02, NFR-07, NFR-10, je Android und iPhone: [Vorlage](team/geraetetest.md).
- Nach dem ersten Hosting prüfen, ob die Client-Adresse hinter dem Proxy stimmt (sonst teilen alle einen Zähler).
- Als Ausbau: Mutation Testing; Komponententests für die Matching-Anzeige.
