# Qualitätssicherung und Tests

**Kurzfassung:** Jausi wird auf drei Ebenen getestet: Unit-Tests im Frontend, API-Integrationstests im Backend, E2E-Tests im Browser.
Die Tests entstanden aus den Akzeptanzkriterien, jeweils in eigenen Commits vor dem Code. Die CI führt alle Ebenen bei jedem Pull Request aus und
erzwingt Coverage-Untergrenzen. Offen: Zeitmessung auf dem Testgerät, Mutation Testing.

## Teststrategie und Testpyramide

| Ebene | Werkzeug | Gegenstand | Ort |
| --- | --- | --- | --- |
| Unit | Vitest | Matching als reine Funktion; Composables (Zustand, Fehler, Offline) mit gestubbtem `fetch` | `frontend/src/**/*.test.ts` |
| Integration | JUnit 5, Spring Boot Test, Testcontainers | Ganze Anwendung auf Zufallsport, echte HTTP-Aufrufe, PostgreSQL 17.7 im Container | `backend/src/test/java` |
| E2E | Playwright, axe-core | Gepackte App mit Datenbank, Chromium mit 360 px Breite | `frontend/e2e` |

Die Tests leiten sich aus den Akzeptanzkriterien (AK) in [requirements.md](requirements.md) ab. Testnamen nennen meist Story und AK; Sicherheits- und Infrastrukturtests sind nach ihrem Thema benannt.
Testdaten stammen aus `data/test/`, das Matching nutzt `matching-cases.csv`.

**Warum das Backend kaum isolierte Unit-Tests hat:** Es enthält kaum Fachlogik, vor allem Validierung, Eindeutigkeit und Kontotrennung.
Das Matching liegt bewusst im Frontend ([ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md)). Die Regeln stecken in
Datenbank-Constraints und Sicherheitskonfiguration, die ein gemockter Unit-Test gar nicht berührt. Tests über HTTP prüfen das
beobachtbare Verhalten und überstehen interne Umbauten. Der Preis ist ein nötiger Docker-Dienst und eine längere Laufzeit.

### Tests ausführen

```bash
cd frontend && npm ci && npm run lint && npm run test:coverage
cd ../backend && bash mvnw verify   # braucht Docker; Windows: .\mvnw.cmd verify
```

E2E: die App mit Datenbank starten ([implementation.md](implementation.md#datenbank)), dann in `frontend/` einmalig `npx playwright install chromium` und `npm run test:e2e`. Eine andere Adresse als Port 8080 setzt `E2E_BASE_URL`.

## Qualitäts-Gates in der CI

Workflow [app-ci.yml](../.github/workflows/app-ci.yml), bei jedem Pull Request und bei jedem Push auf `main`.

| Gate | Wo | Schwelle | Status |
| --- | --- | --- | --- |
| Formatierung (Prettier) | Job „Build and verify“ | keine Abweichung | aktiv |
| ESLint (Vue, TypeScript) | Job „Build and verify“ | keine Fehler | aktiv |
| Typprüfung (`vue-tsc`) | Frontend-Build | keine Fehler | aktiv |
| Vitest mit Coverage | Job „Build and verify“ | alle Tests grün, mindestens 80 % Zeilen | aktiv |
| JUnit-Tests, JaCoCo | `./mvnw verify` | alle Tests grün, mindestens 80 % Zeilen | aktiv |
| E2E mit Playwright | Job „End-to-end tests“ | alle Tests grün, bei Fehler ein Wiederholungslauf | aktiv |
| Barrierefreiheit (axe) | Teil der E2E-Tests | keine Verstöße der Stufe serious oder critical | aktiv |
| Dokumentationsprüfung | eigener Workflow | Links, Budgets, Begriffe | aktiv |
| Mutation Testing | – | – | geplant |
| Zeitmessung NFR-02, NFR-07 | Vitest- und JUnit-Test | höchstens 1 s je Lauf bzw. Anfrage | aktiv |

Die 80 % sind Untergrenzen, keine Ziele: Stories im Bau sollen das Gate nicht brechen. Gemessen liegt das Backend deutlich darüber (siehe Messwerte).

## Rückverfolgbarkeit

✅ automatisiert · 🟡 teilweise · ⏳ offen. „BE“ ist die Testklasse im Backend, „FE“ die Datei in `frontend/src`, „E2E“ die Datei in `frontend/e2e`.

| Story | AK | Tests | Status |
| --- | --- | --- | --- |
| US-01 Zutat hinzufügen | 1–3 | BE `PantryTest.us01*`; FE `pantry/usePantry.test.ts`; E2E `pantry.spec` | ✅ |
| US-02 Vorrat anzeigen | 1–2 | BE `PantryTest.us02*`; FE `usePantry.test.ts`; E2E `acceptance.spec` › US-02 AK 2 | ✅ |
| US-03 Zutat entfernen | 1–2 | BE `PantryTest.us03*`; FE `usePantry.test.ts`; E2E `acceptance.spec` › US-03 AK 2 | ✅ |
| US-13 Zutatenvorschläge | 1–4 | BE `IngredientSuggestionTest.ak1…, ak3…, ak4…`; FE `components/useIngredientSuggestions.test.ts` (AK 2 nur FE) | ✅ |
| US-04 Rezept anlegen | 1–4 | BE `RecipeCreateTest.ak1…ak4`; FE `recipes/useRecipeForm.test.ts`; E2E `recipes.spec` | ✅ |
| US-05 Archiv, Rezept öffnen | 1–3 | BE `RecipeArchiveTest`; FE `useRecipeArchive.test.ts`, `useRecipeDetail.test.ts`; E2E `acceptance.spec` › US-05 AK 3 | ✅ |
| US-06 Rezept bearbeiten | 1–3 | BE `RecipeEditTest`; FE `useRecipeForm.test.ts`; E2E `recipes.spec` | ✅ |
| US-19 Rezept löschen | 1–3 | BE `RecipeDeleteTest`; FE `useRecipeDetail.test.ts`; E2E `acceptance.spec` › US-19 AK 1 | ✅ |
| US-08 Passende Rezepte | 1–3 | FE `matching/matching.test.ts` (13 CSV-Fälle), `useMatching.test.ts`; E2E `matching.spec` › „US-08 AK 1: filter shows only fully matching recipes“, „US-08 AK 3: no fully matching recipe shows a hint“ | ✅ |
| US-09 Fehlende Zutaten | 1–3 | FE `matching.test.ts`, `useMatching.test.ts`; E2E `offline.spec` › AK 1 prüft „alles da“ und „1 fehlt“ im Archiv | ✅ |
| US-23 Konto anlegen | 1–3 | BE `AccountRegistrationTest`; FE `account/useSession.test.ts`; E2E `pantry.spec` | ✅ |
| US-24 Anmelden, abmelden | 1–4 | BE `SessionTest` (inkl. 30 Minuten Inaktivität), `AccountIsolationTest`; FE `useSession.test.ts`; E2E `account.spec`, `acceptance.spec` › US-24 AK 1 (zweiter Browserkontext) | ✅ |
| US-26 Konto löschen | 1–3 | BE `AccountDeletionTest`; FE `account/useAccountDeletion.test.ts`; E2E `account.spec` › account deletion | ✅ |
| US-31 Datenschutz, Impressum | 1–3 | FE `legal/legal.test.ts`, `pages/legal/legalPages.test.ts`; AK 3 nur teilweise: Kontaktangaben sind fiktiv, die App ist nicht gehostet ([#36](https://github.com/NeloBorcram/Jausi/issues/36)) | 🟡 |
| US-30 Offline lesen | 1–3 | FE `offline/offlineFallback.test.ts`, `offlineCache.test.ts`, `offlineRules.test.ts` (Kopie, Hinweis, nur lesen, Löschen beim Abmelden, 7 Tage Höchstalter); E2E `offline.spec` (AK 1–3 im Flugmodus) | ✅ |

| NFR | Prüfung | Status |
| --- | --- | --- |
| NFR-01 360 px | E2E läuft mit 360 px Breite; kein Test auf horizontales Scrollen, kein Test auf echten Geräten | 🟡 |
| NFR-02 Matching ≤ 1 s | FE `matching/matching.performance.test.ts`: Referenzdatensatz, 50 Läufe, Median 0,23 ms, Maximum 1,1 ms (03.12.2026). Messung im Unit-Test auf dem Entwicklungsrechner, nicht auf dem Testgerät | 🟡 |
| NFR-03 Daten bleiben erhalten | BE `PersistenceTest`, `PantryTest.us01Ak3…`; E2E Zweitkontext und Neuladen; kein Neustart-Test | 🟡 |
| NFR-04 Fehlermeldungen | BE `…ak2_*` (Feld im Fehler); FE Offline-Tests je Composable, `api/client.test.ts`; E2E Löschabfrage | 🟡 |
| NFR-05 Matching ohne Oberfläche | FE `matching.test.ts`: vollständig, teilweise, fehlend, leerer Vorrat | ✅ |
| NFR-06 Datenschutz | BE `passwordIsStoredOnlyAsHash`, `sessionCookieIsHttpOnlyAndSameSiteLax`, `*IsolationTest`, `SecurityRulesTest`; EU-Hosting und Verschlüsselung nicht testbar in der CI | 🟡 |
| NFR-07 Vorschläge ≤ 1 s | BE `IngredientSuggestionPerformanceTest`: ganzer Katalog, 20 Präfixe, Median 10 ms, Maximum 22 ms (03.12.2026). Messung im API-Test auf dem Entwicklungsrechner, nur Serverseite, nicht auf dem Testgerät | 🟡 |
| NFR-08 Suche ≤ 1 s | Suche (US-07) nicht umgesetzt | ⏳ |
| NFR-09 Offline lesbar | wie US-30; Serverausfall (502–504) in `offlineRules.test.ts`; E2E nur mit getrennter Verbindung | ✅ |
| NFR-10 Kontrast, Schrift | E2E `accessibility.spec` (axe, WCAG 2 A und AA); Schriftgröße nicht geprüft | 🟡 |

Zusätzliche Tests, die keiner Story gehören:

| Thema | Tests |
| --- | --- |
| Fremdzugriff, CSRF, fehlende Anmeldung | BE `SecurityRulesTest`, `*IsolationTest`, eigene Tests ohne CSRF-Token für Vorrat, Rezept löschen und Konto löschen |
| Login-Sperre (OWASP ASVS 6.3.1, #46): 5 Fehlversuche, 15 Minuten, je E-Mail und IP sowie je E-Mail | BE `LoginThrottlingTest`, `LoginLimitsTest` (inkl. 30 gleichzeitige Versuche), `LoginAttemptsAccountingTest`, `LoginAttemptsStoreTest`, `LoginAttemptsFloodTest`, `LoginInfrastructureErrorTest`; FE `account/loginThrottle.test.ts` |
| Längengrenzen E-Mail und Passwort (#34) | BE `AccountLimitsTest`, `AccountDeletionLimitsTest`, `LegacyPasswordDeletionTest` |
| Längengrenzen Rezept (T14) | BE `RecipeLimitsTest`; FE `recipes/recipeLimits.test.ts` |
| Fehlerformat, ungültige Pfadvariablen | BE `UnexpectedErrorTest`, `PathVariableErrorTest` |
| Gleichzeitiges Hinzufügen zum Vorrat | BE `PantryConcurrencyTest` |

## Messwerte

Stand von `main` nach #54: Backend und Frontend lokal am 03.12.2026 (Linux, Docker), E2E aus der CI.

| Suite | Tests | Ergebnis | Zeilenabdeckung |
| --- | --- | --- | --- |
| Backend (`./mvnw verify`) | 163 in 31 Klassen | alle grün | 93 % (Branches 77 %) |
| Frontend (`vitest run --coverage`) | 289 in 21 Dateien | alle grün | 87,4 % |
| E2E (Playwright) | 19 | alle grün, 14,7 s (CI nach #56) | nicht gemessen |

## Gefundene Fehler

| Befund | Gefunden durch | Status |
| --- | --- | --- |
| Direktaufruf öffentlicher Seiten (geprüft: `/register`) leitete auf `/login` | E2E-Test (zuerst als `test.fixme`) | behoben (#50), Test aktiv |
| Zu lange E-Mail-Adresse scheitert beim Speichern der Sitzung (500 statt 400) | Review | behoben (#46), `AccountLimitsTest` |
| Login-Sperre umgehbar: Zähler nur je E-Mail und IP, Speicher füllbar | Review | behoben (#46, #51), `LoginLimitsTest`, `LoginAttemptsFloodTest` |
| Fehlende Längengrenzen für Rezeptfelder (T14) | Review | behoben (#51), `RecipeLimitsTest` |
| Gleichzeitiges Hinzufügen derselben Zutat zum Vorrat | Review | behoben (#51), `PantryConcurrencyTest` |
| Ungültige Pfadvariablen gaben nach dem Catch-all 500 statt 400 | Review | Regressionstest `PathVariableErrorTest`, behoben (#51) |
| Archiv zeigte bei Ladefehlern eine leere Liste; Filter ohne Vorrat | Review | behoben |
| Rezept anlegen: Namenskonflikt bei gleichzeitigen Anfragen, zu weiter Fang des Unique-Fehlers | Review | behoben |
| Abgelaufene Sitzung (401) meldete nicht lokal ab | Review | behoben |
| Nach dem Abmelden lehnte die Anmeldung im selben Tab mit 403 ab (CSRF-Cookie gelöscht) | Review | behoben, `SessionTest`, E2E `account.spec` |
| Gleichzeitige Registrierung derselben E-Mail ergab 500 statt 409 | Review | behoben, `AccountRegistrationConcurrencyTest` |
| Erfolgsantwort ohne JSON warf eine Ausnahme im API-Client | Review | behoben, `api/client.test.ts` |
| Vorrat nach fehlgeschlagenem Laden: Hinzufügen überschrieb die lokale Kopie mit einer Zutat | Review | behoben, `usePantry.test.ts` |

## Offene Punkte

- Messung von NFR-02 und NFR-07 auf dem Testgerät (bisher nur auf dem Entwicklungsrechner).
- Manueller Gerätetest für NFR-01 und NFR-10, einmal Android, einmal iPhone.
- Mutation Testing einführen; Komponententests für die Matching-Anzeige.
- Aufgabenstellung von Phase 4 abgleichen, sobald sie veröffentlicht ist.
