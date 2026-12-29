---
status: "vorgeschlagen"
datum: "2026-12-27"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0042: Bestätigte Erhaltsbuchung und optionale Vorratsmengen

## Kontext und Fragestellung

Nach dem Einkauf soll der Nutzer tatsächlichen Erhalt bestätigen können (US-20, FR-13, #84, #176). Auch nach der Haushaltsbeta speichert `pantry_item` ausschließlich Katalog-ID und `used_up`; Mengen in Einkaufslisten sind Bedarf, eine optionale Schätzung des vorhandenen Bestands und Packungsgröße, **keine gemessene Vorratsmenge oder Kaufbestätigung**. Der Kurs-MVP bleibt unverändert. [ADR-0033](0033-einkaufsplanung-beta.md) stellt Vorratsbuchungen unter eine Teamentscheidung.

## Entscheidungskriterien

- Explizite Zustimmung zu tatsächlich erhaltenen Mengen, kein automatisches Buchen beim Abhaken.
- Unbekannt bleibt unbekannt; nur kompatible Maßeinheiten addieren, keine geschätzten Umrechnungen.
- Private Konten, eine Buchung pro Einkaufsartikel, transaktionssicher auch bei gleichzeitigen Anfragen.
- N−1-App, manuelle Vorratsänderungen, Undo und Offline-Lese-Kopie bleiben sicher; keine falsche Bestandssicherheit.

## Erwogene Optionen

| Option | Vorteil | Risiko |
| --- | --- | --- |
| Abhaken setzt Vorrat auf vorhanden | Einfach | Kauf ist nicht Erhalt, Menge unbekannt, Gast würde privaten Vorrat ändern |
| Bedarf oder Packungsberechnung zum Vorrat addieren | Wenig UI | Erfundener tatsächlicher Kauf bzw. Vorrat; falsche Mengen und Doppelbuchungen |
| Nur bestätigten Erhalt protokollieren | Tatsächliche Kaufmenge, keine falsche Summe | Zeigt noch keinen gemessenen Gesamtbestand |
| Optionale bestätigte Messung plus Erhaltsjournal (Empfehlung) | Erhalt nachvollziehbar, vorsichtige Addition | Neuer Datenvertrag, Migration, Konflikt- und Undo-Tests erforderlich |

## Entscheidung und Begründung

Vorschlag: getrennte Beta mit optionaler bestätigter Messung eines Vorratseintrags und einmaligem Erhaltsjournal. Erst die Nutzerin bestätigt tatsächliche Menge und Einheit, nicht die berechneten Einkaufsangaben. Ein vorhandener unbekannter Vorrat bleibt mengenmäßig unbekannt. Nur explizit leerer bzw. zuvor gemessener Vorrat mit gleicher Einheit kann exakt fortgeschrieben werden. Der Listeneigentümer bucht ausschließlich in den eigenen Vorrat; Gast und eingeladene Bearbeiter erhalten kein Vorratsrecht.

Technischer Entwurf und Abnahme: [Erhaltsbuchung](../team/stock-receipts.md). Eigenständige Funktionsfreigabe neben der Einkaufslistenfreigabe; zuerst aus, auch im Staging, bis die Voraussetzungen erfüllt sind.

## Folgen

- Bestehende Vorratseinträge erhalten keine rückwirkend geratenen Mengen. Lesen und Mengen-Matching bleiben getrennt.
- Bestätigte Messung ist ein letzter dokumentierter Stand, keine Garantie über ungebuchte Verbräuche.
- Datenbankmigration und N−1-Rollback nach [ADR-0011](0011-kompatibilitaet-und-schema-versionierung.md) prüfen; Altclients können keinen unbekannten Vorrat als exakt ausgeben.
- Journal und Vorschau sind kontogebunden; Aufbewahrung, Kontolöschung und Korrektur werden vor Aktivierung geklärt. Keine Daten oder Buchungsrechte für öffentliche Gastlinks.
- Der bestehende gemeinsame Haushaltsvorrat bleibt unverändert; gemessene Haushaltsmengen, Verbrauch beim Kochen und Offline-Schreibwarteschlange werden nicht vorweggenommen.

## Bestätigung

Geplante Prüfungen: bekannte/unklare Ausgangsmengen, Packung statt Bedarf, inkompatible Einheiten, Erhalt erst nach Zustimmung, erneutes Abhaken und wiederholter Request, veraltete Vorschau, parallele Buchung, Kontotrennung, Gast, Listenmitglied, Kontolöschung, alter Client nach Migration sowie Mengen-Anzeige und Undo. Keine Implementierung oder Freigabe mit diesem Entwurf.

## Erneute Prüfung und Referenzen

[ADR-0033](0033-einkaufsplanung-beta.md), [Datenmodell](../datenmodell.md), [Anforderungen](../requirements.md). Neubewertung vor gemessenen Haushaltsmengen, Verbrauchsbuchung oder Mengen-Matching.
