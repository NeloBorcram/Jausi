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

## Schnellstart

- **Rezepte:** alles oder fehlende Zutaten zur Liste hinzufügen; Vorrat per ortsfesten Chips prüfen; Portionen und Alternativen wählen.
- **Einkaufen:** Liste ohne Namen beginnen; frühere Artikel und Favoriten schnell ergänzen, teilen oder abhaken.
- **Kochen:** Mahlzeit starten, Schritte fokussieren, mit optionalem Timer pausieren und im selben Tab fortsetzen.
- **Verwaltung:** unter Features Zielgruppen wählen; im Konto den Status der Beta-Mail ansehen. Relay-Annahme ist keine bestätigte Zustellung.

## Lieferumfang und bestehende Planung

| Priorität | Lieferumfang | Bestehende Planung |
| --- | --- | --- |
| P0 (Beta) | Persönliche Listen; freie und Katalogartikel; alles oder fehlende Zutaten; Chips; Mengen zusammenführen; Packungen berechnen; Kategorien; Abhaken; wieder öffnen | US-12, FR-09, #83, #549 |
| P0 (Beta) | Schnelle Rezepterfassung und Kochmodus; Schritte fokussieren; Zutaten stets erreichbar | US-16, #238 |
| P1 (Beta) | Gemeinsame Einkaufslisten für angemeldete Konten mit einmaliger Einladung, Bearbeitung und Widerruf | #318 |
| P1 (geplant) | Dauerhafte Haushalte mit gemeinsamem Vorrat und automatischer Aktualisierung | #318 |
| P1 (Beta) | Gastlinks mit Widerruf, 72-Stunden-Ablauf und Abhaken; Live-Ansicht. Hinzufügen und Kopieren als eigene Liste später | Erweiterung von #318 |
| P1 (geplant) | Erhalt bestätigen, Vorrat optional buchen; Kochabschluss mit bestätigter Verbrauchsbuchung, keine doppelte Buchung | US-20, FR-13, #84, #176 |
| P1 (Beta) | Persönliche Favoriten für häufige Einkaufsartikel (Lebensmittel und Zusatzartikel), schnelle Wiederverwendung | #86 |
| P1 (geplant) | Gespeicherte Sortierung | #86 |
| P2 (geplant) | Opt-in Benachrichtigungen, danach Offline-Schreiben mit sichtbaren Konflikten | US-28, FR-19 |
| P1 (Beta) | Freiwillige Ersatzvorschläge für eigene Rezepte; getrennte Rezeptkopie mit bestätigter Zutaten-, Mengen- und Zubereitungsprüfung | #547 |
| P2 (geplant) | Verknüpfte Rezeptkomponenten mit Mengen; alternative Zubereitungsschritte | #238 |

## Erste Beta und Abnahmekriterien

- Rezept Bolognese auswählen, fehlende Zutaten prüfen, Angebot „Alles hinzufügen“ bleibt verfügbar.
- 250 g und 500 g Mehl ergeben gemeinsam 750 g Bedarf. Mit 200 g bekanntem Vorrat fehlen 550 g; eine 1-kg-Packung reicht. Angaben ohne Menge werden nie als exakte Zahl behandelt.
- Artikelnamen, Mengen und Packungen in der Liste bearbeiten. Abgehakte Artikel wandern nach unten, können zurückgesetzt werden und bleiben nach Neuladen erhalten.
- Artikelfavoriten per Stern speichern und in einer beliebigen eigenen Liste erneut hinzufügen. Menge und Packung übernehmen, aber niemals alten Vorrat oder Abhakstatus.
- Zwei Konten sehen ausschließlich eigene oder explizit geteilte Listen; Favoriten bleiben privat. Der Gastlink erlaubt nur eine eingeschränkte Liste. „Einkaufen & Kochen (Beta)“ teilt eine Freigabe. Gehostetes Staging öffnet die unberührte Zielgruppe im vollen Produktmodus. Andernorts bleibt sie aus; Owner kann sie gezielt öffnen. Explizite Wahl bleibt erhalten.
- Der Menüpunkt Kochen öffnet die aktuelle Mahlzeit oder den Rezeptkatalog. Gespeicherte Rezepte öffnen direkt den ersten Kochschritt. Auf Mobilgeräten bleiben alle Schritte erreichbar. Eigene Rezepte können mit ausgewählten Alternativen als neue Kopie gespeichert werden. Originale bleiben unverändert; keine Ernährungs- oder Allergengarantie.
- Keine automatische Vorratsänderung, Offline-Warteschlange oder vollständige Haushaltsfreigabe. Eingeladene Listenmitglieder können Artikel bearbeiten; Eigentümer können den Zugang widerrufen. Unbekannte Mengen werden nicht geschätzt. Einkauf und Kochmodus benötigen aktive Online-Freigabe; Kochfortschritt bleibt im geöffneten Tab.

## Nächste Sicherheits- und UX-Grenzen

Haushaltsmitgliedschaft ist kein Verwaltungsrecht. „Gastlinks (Beta)“ erlaubt neben der Einkaufsliste eine eigene Zielgruppe. Der Eigentümer erzeugt einen Link, kopiert ihn und kann ihn widerrufen oder ersetzen. Ein Link gilt 72 Stunden und erlaubt ausschließlich Lesen und Abhaken. Der Schlüssel steht im URL-Fragment und wird nur als Hash gespeichert. Staging erfordert weiterhin den bestehenden HTTP-Zugang; Produktion benötigt für Gäste kein Jausi-Konto. Gast-API und Oberfläche zeigen nur Einkaufsartikel, keine Konto-, Bestands- oder Rezeptdaten. Beide Ansichten aktualisieren sich bei Sichtbarkeit etwa alle acht Sekunden; keine Push-Mitteilung. Schaltet der Admin eine Zielgruppe aus, ist der Link bis zur erneuten Freigabe nicht nutzbar. Eine externe Kontosperre allein widerruft keinen bereits delegierten Gastlink; Widerruf, Listenlöschung oder Ablauf beenden ihn.

Eine zusätzliche Navigation über Warenkorb kann später als Alternative zur Einkaufsregisterkarte getestet werden. Kein zweiter Pflichtweg. Vor weiterer Freigabe auf iPhone und Android testen; tatsächliche Login-, Synchronisations- und Offline-Abnahme dokumentieren.
