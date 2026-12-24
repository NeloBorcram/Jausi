# API-Design

`GET /actuator/health` ist öffentlich und kein Fachendpunkt.

> [!NOTE]
> Mit AI erarbeitet. Grundregeln und Begründungen zur [Spezifikation](../api/openapi.yaml); Namen wie im [Datenmodell](datenmodell.md).

## Grundregeln

- **REST mit JSON** über HTTPS, alle Pfade unter `/api`. Felder in camelCase, Texte in UTF-8.
- **Anmeldung über ein Sitzungscookie** aus dem Anmeldebaustein des Frameworks: `HttpOnly`, `Secure`, `SameSite=Lax`, gültig 30 Minuten nach der letzten Nutzung, auch über das Schließen des Browsers hinaus (US-24 AK 4). Ändernde Anfragen schützt der CSRF-Mechanismus des Frameworks. Jausi setzt **nur technisch notwendige Cookies**: das Sitzungscookie und, falls der CSRF-Mechanismus eines braucht, dessen Cookie. Tracking oder Werbung gibt es nicht (NFR-06).
- **E-Mail-Adresse:** Registrierung und Anmeldung normalisieren sie gleich ([Datenmodell](datenmodell.md#entitäten)).
- **Ohne Anmeldung** erreichbar sind Registrierung, Anmeldung und die Auth-Optionen, dazu die Seiten Datenschutzerklärung und Impressum (US-31), die die Web-App ausliefert. Alle anderen Endpunkte antworten ohne gültige Sitzung mit `401`.
- **Nur eigene Daten:** Der Server bestimmt das Konto ausschließlich aus der Sitzung. Kein Pfad und kein Anfragekörper enthält eine `accountId`; jede Abfrage auf Vorratseinträge und Rezepte ist auf das Konto der Sitzung eingeschränkt. Die ID eines fremden Rezepts ergibt `404`, als gäbe es es nicht, damit fremde Daten weder lesbar noch erkennbar sind (FR-16, NFR-06).
- **Größe:** Anfragekörper über 256 KB ergeben `413`, auch ohne `Content-Length`.
- **Sortierung:** Listen kommen alphabetisch nach Name, ohne Beachtung der Groß-/Kleinschreibung.

`GET /api/auth/permissions`: Sitzungsrollen und Verwaltungsfunktionen (Standard: aus; [ADR-0017](adr/0017-private-verwaltungsaktionen.md)). `GET /api/auth/features`: `developerPreview` (Standard: aus, `Cache-Control: no-store`). Rechteprüfung je Aktion.

Sitzungsübersicht: nur anwendungsseitige Sitzungen, keine Sitzungskennungen (#332). Kochvorlieben: [ADR-0019](adr/0019-freiwillige-profilvorlieben.md).

## Endpunkte und Datenformate

Maßgeblich ist der Vertrag [api/openapi.yaml](../api/openapi.yaml) (OpenAPI 3.1): alle Endpunkte, Anfrage- und Antwortformate sowie das einheitliche Fehlerformat. Gültige Rezepte nach den [fachlichen Regeln](requirements.md#fachliche-regeln). `GET /api/recipes` liefert alle Rezepte des Kontos vollständig, damit die Web-App mit zwei Anfragen (Vorrat, Rezepte) Archiv, Matching und lokale Kopie füllt ([ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md)).

## Matching

Das Matching ist eine **reine Funktion in der Web-App** ohne Zugriff auf Netz, Speicher oder Oberfläche ([ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md)). Die Web-App übergibt ihr Vorrat und Rezepte aus `GET /api/pantry` und `GET /api/recipes` oder, ohne Verbindung, aus der lokalen Kopie (US-30). Dieselbe Funktion liefert die Anzahl im Archiv und die fehlenden Zutaten in den Rezeptdetails (US-09 AK 1 bis 3); die API kennt kein Matching:

```text
computeMatching(recipes: list of {recipeId, name, ingredientIds}, pantry: set of ingredientId)
  → list of {recipeId, name, missingCount, missingIngredientIds}
```

Fehlend ist jede Zutat des Rezepts, die nicht im Vorrat steht oder aufgebraucht ist; Mengen spielen keine Rolle. Die Funktion ist damit ohne Server und Oberfläche testbar, für vollständige, teilweise und fehlende Übereinstimmung sowie leeren Vorrat (NFR-05); die Testfälle stehen in [matching-cases.csv](../data/test/matching-cases.csv). Gespeichert wird nichts; jede Abfrage nutzt den aktuellen Vorrat.

## Fehler

Format und Codes stehen in der Spezifikation. Die API liefert nur Codes (`code`, je Feld `field` und `reason`), keine Texte für Nutzer; die Web-App übersetzt sie ([ADR-0006](adr/0006-sprache-im-code-und-mehrsprachigkeit.md)). Bewusste Entscheidungen dazu:

- **Fremde Daten ergeben `404`, nicht `403`**, damit sie weder lesbar noch erkennbar sind; `403` bedeutet fehlende Berechtigung oder fehlgeschlagene CSRF-Prüfung.
- **`INVALID_CHARACTERS`** meldet Steuerzeichen; Zeilenumbrüche nur in den Zubereitungsschritten erlaubt.
- **Anmeldung verrät nichts:** `401` sagt nicht, ob E-Mail oder Passwort falsch war (US-24 AK 2).
- **Bewusst hingenommen:** `409` bei der Registrierung verrät, dass eine E-Mail-Adresse bereits ein Konto hat, weil US-23 AK 2 genau diesen Hinweis verlangt.
- Der Hinweis „Offline“ (NFR-04, US-30) entsteht in der Web-App bei nicht erreichbarem Server. `502` bis `504` gelten so bei Änderungen; beim Laden zeigen sie die Kopie oder „nichts gespeichert“. Beim Abmelden und bei `401` löscht die Web-App die lokale Kopie (US-30 AK 3).

## Rückverfolgbarkeit

| Story | Endpunkt | Entität |
| --- | --- | --- |
| US-01 | `PUT /api/pantry/{ingredientId}` | `PantryItem` |
| US-02 | `GET /api/pantry` | `PantryItem`, `Ingredient` |
| US-03 | `PUT /api/pantry/{ingredientId}/used-up`, `DELETE /api/pantry/{ingredientId}` | `PantryItem` |
| US-04 | `POST /api/recipes` | `Recipe`, `RecipeIngredient` |
| US-05 | `GET /api/recipes`, `GET /api/recipes/{id}` | `Recipe`, `RecipeIngredient`, `Ingredient` |
| US-06 | `PUT /api/recipes/{id}` | `Recipe`, `RecipeIngredient` |
| US-08, US-09 | kein eigener Endpunkt: Web-App rechnet auf `GET /api/pantry` und `GET /api/recipes` | berechnet, nicht gespeichert |
| US-13 | `GET /api/ingredients?search=` | `Ingredient` |
| US-19 | `DELETE /api/recipes/{id}` | `Recipe`, `RecipeIngredient` |
| US-23 | `POST /api/account` | `Account` |
| US-24 | `POST`, `GET`, `DELETE /api/session` | `Account`, Sitzung des Frameworks |
| #174 | `PUT /api/account/avatar` | `Account` |
| US-26 | `DELETE /api/account` | `Account` mit allen abhängigen Daten und Sitzungen |
| US-30 | kein eigener Endpunkt: lokale Kopie aus `GET /api/pantry` und `GET /api/recipes` | lokal im Browser |
| US-31 | kein Endpunkt: statische Seiten der Web-App | – |
