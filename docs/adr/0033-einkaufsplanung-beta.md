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

Bedarf gleicher Zutat und kompatibler Einheit summieren, bekannten Vorrat nur einmal abziehen, Packungen erst danach aufrunden. Unbekannte Mengen nicht raten. Abhaken bedeutet gekauft; erst bestätigter Erhalt darf Vorrat ändern.

Private Einkaufsfavoriten erweitern dieselbe Beta: je Konto maximal 100 wiederverwendbare Artikelvorlagen (Katalog-ID bzw. normalisierter Freitext und Kategorie). Menge und Packungsgröße bleiben erhalten; ein früherer Vorrat und Abhakstatus werden nicht gespeichert. Kein Zugriff für andere Konten.

Die mobile Erprobung v0.6 ergänzt eine private, löschbare Historie von maximal 1.000 verschiedenen Artikeln pro Konto. Nur erfolgreiche Hinzufügungen zählen; Vorschläge sind unabhängig vom Listenlebenszyklus, Präfix und Häufigkeit priorisiert. Keine Übernahme von Mengen, Kaufstatus oder anderen Mitgliedsdaten.

### Staging-Erweiterung v0.7

Manuel beauftragte Einkaufsabschluss und Archiv als Beta-Erweiterung, weiterhin außerhalb des Kurs-MVP. Nur der Listeneigentümer bestätigt gekaufte Artikel. In derselben Transaktion werden noch nicht bestätigte Katalogzutaten mit tatsächlichem Einkaufsbedarf im persönlichen Vorrat als vorhanden gesetzt; Freitext wird nicht übernommen, Mengen werden nicht automatisch verbucht. Bestätigte Artikel sind nicht mehr veränderbar, Wiederholung ist idempotent. Bei ausschließlich gekauften oder gedeckten Artikeln wird die Liste archiviert und der Gastlink widerrufen. Mitglieder behalten Lesezugriff; neue Einladungen und Artikeländerungen sind gesperrt. Maximal 20 aktive bzw. 100 eigene Listen insgesamt; archivierte Listen können gelöscht werden.

Sortierreihenfolge und Anzeige abgehakter Artikel sind lokale Anzeigepräferenzen (Gast und Konto getrennt), kein Teil der Listenfreigabe. Teilen verwendet das native Teilen-Menü, sofern verfügbar, sonst die Kopierfunktion.

## Folgen

- Beta-Erweiterung: explizite Listenmitgliedschaft mit einmalig verwendbarem, privat übermitteltem Einladungscode (256 Bit, nur Hash gespeichert, 24 Stunden gültig; eine offene Einladung und bis zu zehn Mitglieder pro Liste). Angemeldete Empfänger bestätigen die Einladung. Mitglieder können Artikel bearbeiten und verlassen; Eigentümer verwalten Mitglieder, Listenname und Löschung. Keine Haushalts-, Vorrats- oder App-Rollenfreigabe. Mitglieds-E-Mail ist dem Eigentümer nach bestätigter Einladung sichtbar.
- Gastfreigabe als eigenständig abschaltbare Beta: einmaliger Link für genau eine Liste, 72 Stunden gültig; eine neue Freigabe widerruft die alte. Nur Abhaken und Wiederöffnen. Kein Konto, Rezeptname oder Vorratsstand im Gast-API.
- Alternative zur Sitzungsanmeldung: zufälliger 256-Bit-Schlüssel im URL-Fragment; Speicherung nur als SHA-256-Hash. Nur der eigene Header der exakt begrenzten Gast-API trägt den Schlüssel. Die Staging-Basisauthentifizierung bleibt getrennt. Die Berechtigung endet bei Ablauf, Widerruf, Listenlöschung oder fehlender Zielgruppenfreigabe.
- Benachrichtigungen freiwillig; zunächst Aktualisierung über Polling. Keine zusätzlichen Dienste.
- Kein Offline-Schreiben bis zur geprüften Konfliktbehandlung. Mengen- und Kochbuchungen erst nach Teamentscheidung und eigenen Tests.

## Bestätigung

Tests: Kontotrennung, zweimaliger Bedarf, 250 g plus 500 g bei 1 kg Packung, 200 g Vorrat, unbekannte Mengen, Freitext, Abhaken, Wiederaufnahme und Gerätewechsel. Gastlinks: getrennte Abnahme für unbefugte Änderung, Ablauf, Widerruf, Kontentrennung und Cache-Verzicht. Haushalte bleiben eine spätere Erweiterung.

## Erneute Prüfung und Referenzen

[Anforderungen](../requirements.md), [MVP](../mvp.md), [ADR-0005](0005-offline-lesen-und-matching-im-client.md). Neubewertung vor der Gastfreigabe oder Vorratsbuchung.
