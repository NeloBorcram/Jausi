# Qualitätssicherung und Tests

**Kurzfassung:** Jausi wird auf drei Ebenen getestet: Unit-Tests im Frontend, API-Integrationstests im Backend, E2E-Tests im Browser.
Die Tests entstanden aus den Akzeptanzkriterien, getrennt vom Code erzeugt. Die CI führt alle Ebenen bei jedem Pull Request aus und
erzwingt Coverage-Untergrenzen. Offen: Offline-Lesen, Lasttests, Mutation Testing, Lint.

## Teststrategie und Testpyramide

| Ebene | Werkzeug | Gegenstand | Ort |
| --- | --- | --- | --- |
| Unit | Vitest | Matching als reine Funktion; Composables (Zustand, Fehler, Offline) mit gestubbtem `fetch` | `frontend/src/**/*.test.ts` |
| Integration | JUnit 5, Spring Boot Test, Testcontainers | Ganze Anwendung auf Zufallsport, echte HTTP-Aufrufe, PostgreSQL 17.7 im Container | `backend/src/test/java` |
| E2E | Playwright, axe-core | Gepackte App mit Datenbank, Chromium mit 360 px Breite | `frontend/e2e` |

Die Tests leiten sich aus den Akzeptanzkriterien (AK) in [requirements.md](requirements.md) ab. Testnamen nennen Story und AK.
Testdaten stammen aus `data/test/`, das Matching nutzt `matching-cases.csv`.

**Warum das Backend keine isolierten Unit-Tests hat:** Es enthält kaum Fachlogik, vor allem Validierung, Eindeutigkeit und Kontotrennung.
Das Matching liegt bewusst im Frontend ([ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md)). Die Regeln stecken in
Datenbank-Constraints und Sicherheitskonfiguration, die ein gemockter Unit-Test gar nicht berührt. Tests über HTTP prüfen das
beobachtbare Verhalten und überstehen interne Umbauten. Der Preis ist ein nötiger Docker-Dienst und eine längere Laufzeit.

## Qualitäts-Gates in der CI

Workflow [app-ci.yml](../.github/workflows/app-ci.yml), bei jedem Pull Request nach `main` und bei jedem Push auf `main`.

| Gate | Wo | Schwelle | Status |
| --- | --- | --- | --- |
| Formatierung (Prettier) | Job „Build and verify“ | keine Abweichung | aktiv |
| Typprüfung (`vue-tsc`) | Frontend-Build | keine Fehler | aktiv |
| Vitest mit Coverage | Job „Build and verify“ | alle Tests grün, mindestens 80 % Zeilen | aktiv |
| JUnit-Tests, JaCoCo | `./mvnw verify` | alle Tests grün, mindestens 80 % Zeilen | aktiv |
| E2E mit Playwright | Job „End-to-end tests“ | alle Tests grün, bei Fehler ein Wiederholungslauf | aktiv |
| Barrierefreiheit (axe) | Teil der E2E-Tests | keine Verstöße der Stufe serious oder critical | aktiv |
| Dokumentationsprüfung | eigener Workflow | Links, Budgets, Begriffe | aktiv |
| ESLint | – | – | geplant |
| Mutation Testing | – | – | geplant |
| Lasttest für NFR-02, NFR-07 | – | höchstens 1 s | geplant |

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
| US-08 Passende Rezepte | 1–3 | FE `matching/matching.test.ts` (13 CSV-Fälle), `useMatching.test.ts`; keine Oberflächenprüfung im E2E | 🟡 |
| US-09 Fehlende Zutaten | 1–3 | FE `matching.test.ts`, `useMatching.test.ts`; keine Oberflächenprüfung im E2E | 🟡 |
| US-23 Konto anlegen | 1–3 | BE `AccountRegistrationTest`; FE `account/useSession.test.ts`; E2E `pantry.spec` | ✅ |
| US-24 Anmelden, abmelden | 1–4 | BE `SessionTest` (inkl. 30 Minuten Inaktivität), `AccountIsolationTest`; FE `useSession.test.ts`; E2E `account.spec`, `acceptance.spec` › US-24 AK 1 (zweiter Browserkontext) | ✅ |
| US-26 Konto löschen | 1–3 | BE `AccountDeletionTest`; FE `account/useAccountDeletion.test.ts`; E2E `account.spec` › account deletion | ✅ |
| US-31 Datenschutz, Impressum | 1–3 | FE `legal/legal.test.ts`, `pages/legal/legalPages.test.ts` (Inhalt der Platzhalter nicht geprüft) | ✅ |
| US-30 Offline lesen | 1–3 | in Arbeit (PR #49) | ⏳ |

| NFR | Prüfung | Status |
| --- | --- | --- |
| NFR-01 360 px | E2E läuft mit 360 px Breite; kein Test auf horizontales Scrollen, kein Test auf echten Geräten | 🟡 |
| NFR-02 Matching ≤ 1 s | nicht gemessen | ⏳ |
| NFR-03 Daten bleiben erhalten | BE `PersistenceTest`, `PantryTest.us01Ak3…`; E2E Zweitkontext und Neuladen; kein Neustart-Test | 🟡 |
| NFR-04 Fehlermeldungen | BE `…ak2_*` (Feld im Fehler); FE Offline-Tests je Composable, `api/client.test.ts`; E2E Löschabfrage | 🟡 |
| NFR-05 Matching ohne Oberfläche | FE `matching.test.ts`: vollständig, teilweise, fehlend, leerer Vorrat | ✅ |
| NFR-06 Datenschutz | BE `passwordIsStoredOnlyAsHash`, `sessionCookieIsHttpOnlyAndSameSiteLax`, `*IsolationTest`, `SecurityRulesTest`; EU-Hosting und Verschlüsselung nicht testbar in der CI | 🟡 |
| NFR-07 Vorschläge ≤ 1 s | nicht gemessen | ⏳ |
| NFR-08 Suche ≤ 1 s | Suche (US-07) nicht umgesetzt | ⏳ |
| NFR-09 Offline lesbar | in Arbeit (PR #49) | ⏳ |
| NFR-10 Kontrast, Schrift | E2E `accessibility.spec` (axe, WCAG 2 A und AA); Schriftgröße nicht geprüft | 🟡 |

Schutz vor Fremdzugriff, CSRF und fehlender Anmeldung prüfen `SecurityRulesTest`, `*IsolationTest` und je Schreibzugriff ein Test ohne Token.
Zusätzlich in Arbeit: Login-Sperre und Längengrenzen (#34, PR #46).

## Messwerte

Lokal am 03.12.2026, Windows, Docker Desktop.

| Suite | Tests | Ergebnis | Zeilenabdeckung |
| --- | --- | --- | --- |
| Backend (`./mvnw verify`) | 112 in 15 Klassen | alle grün | 96 % (Branches 77 %) |
| Frontend (`vitest run --coverage`) | 194 in 15 Dateien | alle grün | 86,6 % |
| E2E (CI-Lauf von PR #48) | 13 | 12 grün, 1 übersprungen, 10,0 s | nicht gemessen |

Übersprungen ist `a direct link to /register shows the registration page`: Ein direkter Aufruf von `/register` leitet auf `/login` um, weil
die Sitzungsprüfung gegen die erste Navigation läuft und die Route noch nicht als öffentlich gilt. Der Test ist mit `test.fixme` markiert,
der Fehler ist offen.

## Gefundene Fehler

| Befund | Gefunden durch | Status |
| --- | --- | --- |
| Direktaufruf von `/register` leitet auf `/login` | E2E-Test | offen, `test.fixme` |
| Zu lange E-Mail-Adresse scheitert beim Speichern der Sitzung (500 statt 400) | Review (#34) | in Arbeit, PR #46 |
| Fehlende Längengrenzen für Rezeptfelder (T14) | Review | offen |
| Archiv zeigte bei Ladefehlern eine leere Liste; Filter ohne Vorrat | Review | behoben |
| Rezept anlegen: Namenskonflikt bei gleichzeitigen Anfragen, zu weiter Fang des Unique-Fehlers | Review | behoben |
| Abgelaufene Sitzung (401) meldete nicht lokal ab | Review | behoben |

## Offene Punkte

- Offline-Lesen (US-30, NFR-09) abschließen und testen: PR #49.
- Login-Sperre und Längengrenzen (#34) mergen, Länge der Rezeptfelder festlegen (T14).
- Fixme zu `/register` beheben und den Test aktivieren.
- Messung von NFR-02 und NFR-07 mit dem Referenzdatensatz.
- Manueller Gerätetest für NFR-01 und NFR-10, einmal Android, einmal iPhone.
- ESLint und Mutation Testing einführen; Komponententests für die Matching-Anzeige.
- Aufgabenstellung von Phase 4 abgleichen, sobald sie veröffentlicht ist.
