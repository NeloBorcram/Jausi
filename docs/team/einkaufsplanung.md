# Einkaufsplanung und Kochen – freiwillige Beta

**Kurzfassung:** Freiwillige Beta außerhalb des Kurs-MVP: persönliche Einkaufslisten, optionale Mengen und schrittweiser Kochmodus. [Epic #591](https://github.com/NeloBorcram/Jausi/issues/591), Scope-Entscheidung [T30](teamfragen.md#offen), Architektur [ADR-0033](../adr/0033-einkaufsplanung-beta.md). Keine neue Infrastruktur.

## Zielbild

```mermaid
flowchart TD
    A[Vorrat prüfen] --> B[Passende Rezepte]
    C[Gewünschtes Rezept] --> D[Alles oder Fehlendes hinzufügen]
    B --> D
    D --> E[Optionale Vorratsprüfung]
    E --> F[Einkaufsliste]
    F --> G[Abhaken]
    G --> H[Schrittweise kochen]
    G --> I[Erhalt bestätigen]
    I -.-> A
```

Mengen, Einheiten und Packungsgröße bleiben optional. Nur bestätigter Einkauf ändert die Vorratspräsenz; keine Verbrauchsbuchung.

## Schnellstart

- **Rezepte:** eigene Rezepte und Beispielrezepte direkt in der Lese- und Planungsansicht öffnen. Erst auf „Kopie bearbeiten“ ein Beispiel übernehmen. Alles oder Fehlendes hinzufügen, Vorrat per ortsfesten Chips prüfen und Portionen oder Alternativen wählen.
- **Einkaufen:** Liste ohne Namen beginnen; frühere Artikel und Favoriten schnell ergänzen, teilen oder abhaken.
- **Kochen:** Mahlzeit starten, Schritte fokussieren, mit optionalem Timer pausieren und im selben Tab fortsetzen.
- **Verwaltung:** unter Features Zielgruppen wählen; im Konto den Status der Beta-Mail ansehen. Relay-Annahme ist keine bestätigte Zustellung.

## Adaptive Kochansicht

Staging-Erprobung nach [ADR-0045](../adr/0045-adaptives-kochen.md): optionale Schritthilfen, explizite Rezeptvarianten und drei Bedienvarianten. Der Kurs-MVP bleibt unverändert.

## Einkaufsabschluss und Anzeige (v0.7)

Aktive Liste zuerst; Listentitel öffnet die Listenauswahl, das Drei-Punkte-Menü die Listen-, Freigabe- und Anzeigeoptionen. Persönliche und geteilte Listen bleiben getrennt. Gekaufte Artikel sind eingeklappt; die ortsfeste Artikeleingabe bleibt über der Navigation erreichbar. Haushaltsverwaltung steht im Konto-Menü. Einkaufsabschluss unter offenen Artikeln, bei vollständigem Abhaken oben. Geteilte Listen bleiben sichtbar. Wiederverwendbare Listen bleiben aktiv; bestätigte Artikel sind entfernbar. Vorratsbuchung persönlich oder gemeinsam.

## Lieferumfang und bestehende Planung

| Priorität | Lieferumfang | Bestehende Planung |
| --- | --- | --- |
| P0 (Beta) | Persönliche Listen; freie und Katalogartikel; alles oder fehlende Zutaten; Chips; Mengen zusammenführen; Packungen berechnen; Kategorien; Abhaken; wieder öffnen | US-12, FR-09, #83, #549 |
| P0 (Beta) | Schnelle Rezepterfassung und Kochmodus; Schritte fokussieren; Zutaten stets erreichbar | US-16, #238 |
| P1 (Beta) | Gemeinsame Einkaufslisten für angemeldete Konten mit einmaliger Einladung, Bearbeitung und Widerruf | #318 |
| P1 (Beta) | Dauerhafte Haushalte mit Mitgliederverwaltung und gemeinsamem Vorrat, online | #318 |
| P1 (Beta) | Gastlinks mit Widerruf, 3/7/30 Tagen Gültigkeit und Abhaken; Live-Ansicht. Hinzufügen und Kopieren als eigene Liste später | Erweiterung von #318 |
| P1 (Beta / geplant) | Erhalt bestätigen (Präsenz); [gemessene Mengen](stock-receipts.md) und Kochverbrauch geplant | US-20, FR-13, #84, #176 |
| P1 (Beta) | Persönliche Favoriten für häufige Einkaufsartikel (Lebensmittel und Zusatzartikel), schnelle Wiederverwendung | #86 |
| P1 (Beta) | Lokale Sortierung | #86 |
| P2 (geplant) | Opt-in Benachrichtigungen, danach Offline-Schreiben mit sichtbaren Konflikten | US-28, FR-19 |
| P1 (Beta) | Freiwillige Ersatzvorschläge für eigene Rezepte; getrennte Rezeptkopie mit bestätigter Zutaten-, Mengen- und Zubereitungsprüfung | #547 |
| P2 (geplant) | Verknüpfte Rezeptkomponenten mit Mengen; alternative Zubereitungsschritte | #238 |

## Erste Beta und Abnahmekriterien

- Rezept Bolognese auswählen, fehlende Zutaten prüfen, Angebot „Alles hinzufügen“ bleibt verfügbar.
- 250 g und 500 g Mehl ergeben gemeinsam 750 g Bedarf. Mit 200 g bekanntem Vorrat fehlen 550 g; eine 1-kg-Packung reicht. Angaben ohne Menge werden nie als exakte Zahl behandelt.
- Artikelnamen, Mengen und Packungen in der Liste bearbeiten. Abgehakte Artikel sind bis zur Bestätigung umkehrbar und bleiben gespeichert.
- Artikelfavoriten per Stern speichern und in einer beliebigen eigenen Liste erneut hinzufügen. Menge und Packung übernehmen, aber niemals alten Vorrat oder Abhakstatus.
- Zwei Konten sehen ausschließlich eigene oder explizit geteilte Listen; Favoriten bleiben privat. Der Gastlink erlaubt nur eine eingeschränkte Liste. „Einkaufen & Kochen (Beta)“ teilt eine Freigabe. Gehostetes Staging öffnet die unberührte Zielgruppe im vollen Produktmodus. Andernorts bleibt sie aus; Owner kann sie gezielt öffnen. Explizite Wahl bleibt erhalten.
- Der Menüpunkt Kochen öffnet die aktuelle Mahlzeit oder den Rezeptkatalog. Gespeicherte Rezepte öffnen direkt den ersten Kochschritt. Auf Mobilgeräten bleiben alle Schritte erreichbar. Eigene Rezepte können mit ausgewählten Alternativen als neue Kopie gespeichert werden. Originale bleiben unverändert; keine Ernährungs- oder Allergengarantie.
- Keine automatische Mengenbuchung oder Offline-Warteschlange. Der gemeinsame Vorrat ist getrennt und nur online mit mindestens zwei Mitgliedern verfügbar. Einkauf und Kochen benötigen Online-Freigabe; Kochfortschritt bleibt im Tab.

## Nächste Sicherheits- und UX-Grenzen

Listenmitgliedschaft ist kein Verwaltungsrecht. Private Einmalkodes (24 Stunden) erlauben benannte Einladungen; Beitritt verlangt Anmeldung und Bestätigung. Bestehende Listenmitglieder behalten Zugriff bei deaktiviertem Link-Flag. Dauerhafte Haushalte haben einen Eigentümer und bis zu zwölf Mitglieder. Gemeinsamer Vorrat erscheint ab zwei Mitgliedern zuerst; persönlicher Vorrat bleibt separat. [ADR-0039](../adr/0039-haushalt-und-vorrat.md).

Gastlinks erlauben Lesen und Abhaken für 3 (Standard), 7 oder 30 Tage. Mitgliedschaften bleiben bis zum Widerruf gültig. Links verwenden Fragmente und gespeicherte Hashes. Kontosperre allein widerruft keine Gastlinks. Sichtbare Listen aktualisieren sich alle acht Sekunden.

Vor Freigabe auf iPhone und Android testen; Login-, Synchronisations- und Offline-Abnahme dokumentieren.
