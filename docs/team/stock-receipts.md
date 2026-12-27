# Erhaltsbuchung – technischer Umsetzungsvorschlag

**Kurzfassung:** Nächster Baustein der Einkaufsbeta, außerhalb des Kurs-MVP. Voraussetzung: [ADR-0035](../adr/0035-vorratsmengen-und-erhaltsbuchung.md) und [T32](teamfragen.md#offen). Die aktuelle Einkaufsliste besitzt Mengen, der Vorrat jedoch nur vorhanden/aufgebraucht. Keine Berechnung aus Bedarf, Packungszahl oder früherem Listenvorrat.

## Nutzerfluss

1. Im Bereich „Gekauft“ einer eigenen Liste „Erhalt bestätigen“ wählen. Gäste und Bearbeiter sehen diesen Button nicht.
2. Katalogartikel auswählen, tatsächlich erhaltene Menge und Einheit eingeben. Geplante Menge/Packung als *Hinweis*, niemals als automatisch übernommene Kaufmenge. Freie Artikel, Nonfood und unbekannte tatsächliche Mengen auslassen. Nur serverseitig geprüfte Katalog-ID, keine Namenszuordnung oder Haushaltsartikel anhand des Freitexts.
3. Server-Vorschau pro Artikel: alter bestätigter Vorrat, tatsächlicher Erhalt, Ergebnis oder Konflikt. Nutzer bestätigt die sichtbaren Änderungen ausdrücklich.
4. Ergebnis nach Serverbestätigung anzeigen; Einträge bleiben in der Einkaufsliste als „Erhalt gebucht“ markiert. Nicht erneut buchen beim Zurücksetzen des Einkaufshakens. Korrektur ist getrennte Aktion, keine automatische Subtraktion.
5. Vorrat beim nächsten Online-Laden aktualisieren und Offline-Kopie erneuern. Ein abgebrochener oder unklarer Request führt nicht zu einer optimistischen Mengenänderung.

## Mengenregeln (Akzeptanzbeispiele)

| Ausgangslage vor bestätigtem Erhalt | Tatsächlich erhalten | Ergebnis |
| --- | --- | --- |
| 200 g Mehl gemessen | 1 kg Mehl (nicht 550 g fehlender Bedarf) | 1200 g, Journal 1000 g |
| Mehl ausdrücklich aufgebraucht | 1 kg | 1000 g |
| Mehl vorhanden, Menge unbekannt | 500 g | vorhanden, Menge unbekannt; Journal 500 g |
| Mehl nicht im Vorrat, vorheriger Vorrat nicht bestätigt | 500 g | vorhanden, Menge unbekannt; Journal 500 g |
| Mehl nicht im Vorrat, vorher 0 ausdrücklich bestätigt | 500 g | 500 g |
| 2 Stück Tomaten gemessen | 500 g | nicht buchbar, keine implizite Umrechnung |
| Freier Artikel „Waschmittel“ oder unbekannte Kaufmenge | beliebig | keine Vorratsbuchung |
| Artikel nur abgehakt, nicht erhalten | beliebig | keine Änderung |
| 2 identische bestätigte Requests | 1 kg | genau eine Buchung |

Kanonische Maßeinheiten G, ML, COUNT. KG/L werden exakt in G/ML umgerechnet; keine Umrechnung zwischen Masse, Volumen und Stück. Höchstens drei Dezimalstellen in Basiseinheit, positive tatsächliche Menge und Gesamtgrenze analog `ShoppingQuantity`. Mehrere gelieferte Positionen derselben Zutat kompatibel summieren und eine gemeinsame Wirkung auf den Vorrat anzeigen; Journalpositionen einzeln. Inkompatible Positionen in Vorschau als Konflikt anzeigen, nicht stillschweigend mischen.

## Datenvertrag und N−1-Migration

- Bestehendes `pantry_item` unverändert lesbar; optionales separates `pantry_measurement` (Konto × Zutat, Fremdschlüssel mit Kaskade, positive Dezimalmenge, kanonische Einheit, Zeit des letzten bestätigten Standes). Kein Eintrag = unbekannte Menge, nicht null als Zahl 0.
- Ergänzende monotone Bestandsrevision für Vorschau/Korrektur; auch N−1-Präsenz-Schreibpfade müssen eine relevante Vorgängerrevision ändern bzw. eine nicht mehr vertrauenswürdige Messung invalidieren. Alte `used_up`-Updates und Löschung dürfen keine gültige positive Messung stehen lassen. Alte App darf keine inkonsistente Menge erzeugen, alte DB-Writes müssen nach Migration weiterhin funktionieren.
- Mengen-API und Oberfläche des Vorrats zuerst implementieren und prüfen: explizite Messung/Bearbeitung mit erwarteter Revision; klare Anzeige „zuletzt bestätigt“; Mengen bei Undo nur wiederherstellen, wenn Vorgängerstand und Revision noch stimmen. Im Konflikt bleibt Menge unbekannt bzw. Nutzer misst neu. Kein automatischer Verbrauch.
- `shopping_receipt`: persistentes Erhaltsjournal mit eindeutiger Quellartikel-ID (neue Einkaufsartikel erhalten neue IDs), eigener Konto-ID, Zutaten-ID, tatsächlich erhaltenem Betrag/Einheit, Wirkung und Zeitpunkt; keine fremden Konto-/Rezeptdaten. Bei Listen-/Artikellöschung darf ein Quellartikel nicht wieder buchbar werden. Kontolöschung kaskadiert. Aufbewahrung und Korrekturkonzept vor Freigabe festlegen.
- `shopping_receipt_draft`: befristete serverseitige Vorschau (z. B. 10 Minuten), gebunden an Sitzungskonto, Liste, ausgewählte Artikel, tatsächliche Mengen, Bestands-/Artikelrevisionen und Vorschauergebnisse. Kein Zugang über bloße ID.

## API-Vertragsentwurf (noch kein aktiver OpenAPI-Vertrag)

Erhaltsrouten erfordern aktive Einkaufslisten- **und** Erhaltsfreigabe; Server prüft angemeldetes Konto, Listeneigentum und Zustand. Messungsroute benötigt Erhaltsfreigabe, ohne Zugriff auf Einkaufslisten. Kein `accountId` im Request. Maximal 50 eindeutige Artikel.

| Route | Request / Antwort | Verhalten |
| --- | --- | --- |
| `POST /shopping-lists/{listId}/receipt-previews` | `{items:[{itemId,actualAmount,unit,confirmedPreviouslyEmpty?}]}` → `{previewId,expiresAt,items:[{itemId,ingredientId,receivedAmount,unit,outcome,before,after}]}` | Keine Buchung. `outcome`: ADD_MEASURED, SET_MEASURED, KEEP_UNKNOWN, SKIP_NON_CATALOG, SKIP_UNKNOWN, INCOMPATIBLE_UNIT, ALREADY_RECEIVED, NOT_CHECKED. `before/after`: nullable bestätigte Messung oder unbekannt. |
| `POST /shopping-lists/{listId}/receipts` | `{previewId,confirm:true}` → `{receiptBatchId,items:[{itemId,outcome,receivedAt}]}` | Nur explizit bestätigte, noch aktuelle berechtigte Vorschau. Vorschau-ID = Batch-ID; Wiederholung liefert dasselbe Ergebnis. |
| `GET /shopping-receipts/{receiptBatchId}` | → dasselbe Ergebnis | Antwortverlust anhand der bereits bekannten Vorschau-ID abgleichen, ausschließlich eigenes Journal. |
| `PUT /pantry/{ingredientId}/measurement` | `{amount,unit,expectedRevision}` → neuer bestätigter Stand / Revision | Benutzer bestätigt Messung; kein aus Kaufbedarf hergeleiteter Wert. Separater Löschen-/Unbekannt-Vorgang. |

Bestätigen ohne buchbare Position ist nicht möglich. Für veraltete Vorschau, veränderten Listeneintrag oder Vorrat: 409, neue Vorschau fordern; keine Teilbuchung oder stilles Wiederholen. Fremde Liste/Receipt: 404. Fehlende Sitzung: 401. Geänderte Freigabe: kein Buchen.

## Transaktion und Konflikte

1. Kontosperre, danach Listenzeile; Eigentum, aktuelle Freigabe, Vorschau und alle Artikel prüfen. Nur noch abgehakte, nicht verbuchte Katalogartikel.
2. Betroffene Vorratsschlüssel deterministisch nach Zutaten-ID sperren. Fehlende Zeile atomar anlegen oder konkurrierenden Vorrat neu prüfen. Relevante Revisionen einschließlich N−1-Schreibpfaden vergleichen; berechtigte Korrektur nicht überschreiben.
3. Alle bestätigten, buchbaren Zeilen und Journalmarkierungen zusammen in **einer** Transaktion speichern. Eindeutigkeit der Quellartikel-ID und des Preview-Commits in der Datenbank erzwingen. Wiederholter Request liefert gespeichertes Ergebnis, auch wenn Antwort verloren ging. Ein fehlgeschlagener Teil rollt die gesamte Buchung zurück.
4. Nach Commit serverbestätigten Zustand liefern. Nach Listenlöschung bleibt das private Receipt-Ergebnis für Antwortabgleich verfügbar. Kein Journalzugriff oder Bestandswert im Gast-API, keine implizite Umkehr beim Abhaken.

## Arbeitspakete (Vorschlag für Folge-Issues)

| Priorität | Arbeit und Abnahme |
| --- | --- |
| P0 – Voraussetzung | Optionale Mengenmessung, N−1-Migration und dokumentiertes Undo-/Offline-Leseverhalten; Tests für vorhandene Null-Mengen, manuelles Aufbrauchen/Löschen, Korrektur und Rollback. |
| P0 – API | Server-Vorschau und atomare Receipt-Buchung mit Ledger, Eingabeprüfung, Revisionskonflikten und gesichertem Besitzerzugriff. Erst unabhängige Integrations-/Race-Tests, dann Implementierung. |
| P1 – UX | Mobile Einzel-/Mehrfachbestätigung, tatsächliche Menge, unbekannte/übersprungene Zeilen, eindeutige Gebucht-Markierung, serverbestätigter Status nach Antwortverlust. Staging-Abnahme mit zwei Sitzungen, iPhone/Android. |
| P2 – separat | Korrekturjournal und freiwilliger Verbrauch beim Kochen; gemeinsamer Haushalt/Vorrat und Offline-Konflikte als eigene Scope-Entscheidungen. |

**Verbindliche Regressionen:** Wiederholte bzw. parallele Receipt-Requests verändern jede Quellposition einmal, veraltete Vorschau schreibt nichts, Editor/Gast/Fremdkonto können weder Vorschau noch Buchung lesen/ausführen, Kontolöschung entfernt private Receipts, Rollback auf N−1 ermöglicht weiterhin Präsenzaktionen ohne unzutreffende Menge. Keine Aktivierung vor diesen Nachweisen.
