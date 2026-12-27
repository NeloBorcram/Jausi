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
    G -.-> I[Später: Erhalt bestätigen]
    I -.-> A
```

Der schnelle Weg bleibt ohne Mengen nutzbar. Details zu Menge, Einheit und Packungsgröße sind optional. Der bisherige Vorrat bleibt unverändert. Eine ausdrückliche Erhalts- oder Verbrauchsbuchung ist noch nicht enthalten.

## Lieferumfang und bestehende Planung

| Priorität | Lieferumfang | Bestehende Planung |
| --- | --- | --- |
| P0 (Beta) | Persönliche Listen; freie und Katalogartikel; alles oder fehlende Zutaten; Chips; Mengen zusammenführen; Packungen berechnen; Kategorien; Abhaken; wieder öffnen | US-12, FR-09, #83, #549 |
| P0 (Beta) | Schnelle Rezepterfassung und Kochmodus; Schritte fokussieren; Zutaten stets erreichbar | US-16, #238 |
| P1 (geplant) | Haushalte mit Einladung, eigener Mitgliedschaft und gemeinsamen Listen; aktuelle Ansicht auf zwei Geräten | #318 |
| P1 (geplant) | Sichere Gastlinks mit Widerruf, Ablauf und gezieltem Recht zum Abhaken oder Hinzufügen; optional als eigene Liste kopieren | Erweiterung von #318 |
| P1 (geplant) | Erhalt bestätigen, Vorrat optional buchen; Kochabschluss mit bestätigter Verbrauchsbuchung, keine doppelte Buchung | US-20, FR-13, #84, #176 |
| P1 (Beta) | Persönliche Favoriten für häufige Einkaufsartikel (Lebensmittel und Zusatzartikel), schnelle Wiederverwendung | #86 |
| P1 (geplant) | Gespeicherte Sortierung | #86 |
| P2 (geplant) | Opt-in Benachrichtigungen, danach Offline-Schreiben mit sichtbaren Konflikten | US-28, FR-19 |
| P2 (geplant) | Geprüfte Alternativen für Zutaten und verknüpfte Rezeptkomponenten mit Mengen; Varianten verwenden dieselben Schritte, soweit passend | #547, #238 |

## Erste Beta und Abnahmekriterien

- Rezept Bolognese auswählen, fehlende Zutaten prüfen, Angebot „Alles hinzufügen“ bleibt verfügbar.
- 250 g und 500 g Mehl ergeben gemeinsam 750 g Bedarf. Mit 200 g bekanntem Vorrat fehlen 550 g; eine 1-kg-Packung reicht. Angaben ohne Menge werden nie als exakte Zahl behandelt.
- Artikelnamen, Mengen und Packungen in der Liste bearbeiten. Abgehakte Artikel wandern nach unten, können zurückgesetzt werden und bleiben nach Neuladen erhalten.
- Artikelfavoriten per Stern speichern und in einer beliebigen eigenen Liste erneut hinzufügen. Menge und Packung übernehmen, aber niemals alten Vorrat oder Abhakstatus.
- Zwei Konten sehen ausschließlich eigene Listen und Favoriten. „Einkaufen & Kochen (Beta)“ teilt eine Freigabe. Gehostetes Staging öffnet die unberührte Zielgruppe im vollen Produktmodus. Andernorts bleibt sie aus; Owner kann sie gezielt öffnen. Explizite Wahl bleibt erhalten.
- Der Menüpunkt Kochen öffnet eine Rezeptübersicht mit Beispielkatalog. Gespeicherte Rezepte öffnen direkt den ersten Kochschritt. Auf Mobilgeräten bleiben alle Schritte erreichbar. Vorhandene pflanzliche Varianten bleiben verwendbar.
- Keine automatische Vorratsänderung, Offline-Warteschlange, Haushalts- oder Gastfreigabe. Unbekannte Mengen werden nicht geschätzt. Einkauf und Kochmodus benötigen aktive Online-Freigabe; Kochfortschritt bleibt lokal.

## Nächste Sicherheits- und UX-Grenzen

Haushaltsmitgliedschaft ist kein Verwaltungsrecht. Ein Gastlink ist eine widerrufbare Berechtigung für genau eine Liste; kryptografischer Zufall, gehashter Token, Ablauf, kein Kontozugriff. Default: nur Abhaken. Live-Aktualisierung zunächst per Polling, kein Push-Zwang. Die Liste zeigt nur Einkaufsinformationen, Rezeptbezug optional.

Eine zusätzliche Navigation über Warenkorb kann später als Alternative zur Einkaufsregisterkarte getestet werden. Kein zweiter Pflichtweg. Vor weiterer Freigabe auf iPhone und Android testen; tatsächliche Login-, Synchronisations- und Offline-Abnahme dokumentieren.
