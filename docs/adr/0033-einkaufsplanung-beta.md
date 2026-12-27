---
status: "vorgeschlagen"
datum: "2026-12-26"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0033: Einkaufsplanung als freiwillige Beta

## Kontext und Fragestellung

Manuel wünscht die Umkehrung des bisherigen Vorratsflusses: Rezept wählen, Bedarf prüfen, gezielt einkaufen und gemeinsam kochen. US-12, US-20, US-28 und FR-09 sind außerhalb des bestätigten Kurs-MVP. Mengenvergleich, Haushalte und Gastfreigaben benötigen eine erweiterte Scope-Entscheidung.

## Entscheidungskriterien

- Kein verpflichtendes Inventar und keine Änderung bestehender privater Daten durch eine bloße Auswahl.
- Serverseitige Kontotrennung, überprüfbare Mengen und widerstandsfähige Freigaben.
- Einfache mobile Bedienung; bestehende Rezepte und Vorräte bleiben kompatibel.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Lokale Liste im Browser | Schneller Prototyp | Kein Gerätewechsel oder gemeinsamer Einkauf |
| Persistente Einkaufsliste im bestehenden Monolithen | Gemeinsame Grundlage für Mengen, Freigaben und Live-Ansicht | Migration und Rechteprüfung nötig |
| Externer Listendienst | Vorgefertigte Zusammenarbeit | Zusätzliche Konten, Betrieb und Datenschutz |

## Entscheidung und Begründung

Empfehlung: persistente Listen im Monolithen, zunächst als abschaltbare, private Beta. Neue Daten getrennt vom vorhandenen Vorrat speichern. Manuel beauftragte das Staging zur Erprobung. Die erste Beta setzt auf private Listen. Im gehosteten Staging ist die unberührte Zielgruppe verfügbar; andernorts bleibt sie aus. Explizite Zielgruppen gelten weiter. Teamfreigabe und Produktionsaktivierung bleiben separat.

Bedarf gleicher Zutat und kompatibler Einheit summieren, bekannten Vorrat nur einmal abziehen, Packungen erst danach aufrunden. Unbekannte Mengen nicht raten. Abhaken bedeutet gekauft; erst bestätigter Erhalt darf später Vorrat ändern.

Private Einkaufsfavoriten erweitern dieselbe Beta: je Konto maximal 100 wiederverwendbare Artikelvorlagen (Katalog-ID bzw. normalisierter Freitext und Kategorie). Menge und Packungsgröße bleiben erhalten; ein früherer Vorrat und Abhakstatus werden nicht gespeichert. Kein Zugriff für andere Konten.

## Folgen

- Weitere Iteration: Mitgliedschaft mit expliziter Einladung; getrennte Haushalts- und App-Rollen.
- Gastlink später als widerrufbare, zeitlich begrenzte Berechtigung für genau eine Liste. Nur Abhaken standardmäßig; Hinzufügen nur explizit. Keine Kontodaten oder Vorräte im Gast-API.
- Benachrichtigungen freiwillig; zunächst Aktualisierung über Polling. Keine zusätzlichen Dienste.
- Kein Offline-Schreiben bis zur geprüften Konfliktbehandlung. Mengen- und Kochbuchungen erst nach Teamentscheidung und eigenen Tests.

## Bestätigung

Tests: Kontotrennung, zweimaliger Bedarf, 250 g plus 500 g bei 1 kg Packung, 200 g Vorrat, unbekannte Mengen, Freitext, Abhaken, Wiederaufnahme und Gerätewechsel. Gastlinks und Haushalte erhalten getrennte Sicherheits- und Geräteabnahmen.

## Erneute Prüfung und Referenzen

[Anforderungen](../requirements.md), [MVP](../mvp.md), [ADR-0005](0005-offline-lesen-und-matching-im-client.md). Neubewertung vor der Gastfreigabe oder Vorratsbuchung.
