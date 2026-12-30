---
status: "vorgeschlagen"
datum: "2026-12-30"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0045: Adaptive Kochansicht und Rezeptvarianten

## Kontext und Fragestellung

Manuel beauftragte die geschützte Staging-Erprobung in [#643](https://github.com/NeloBorcram/Jausi/issues/643) außerhalb des Kurs-MVP. US-05, US-16 und AF-5 werden ergänzt. [ADR-0033](0033-einkaufsplanung-beta.md) und [ADR-0041](0041-externe-rezeptintegration.md) bleiben Grundlage.

## Entscheidungskriterien

- Freitext, optionale Mengen und alte Importe bleiben kompatibel.
- Kein zweiter Kochzustand, keine automatische AI-Generierung, keine Allergen-Garantie.
- Alle drei Bedienvarianten auf Staging ohne Neustart erprobbar.

## Erwogene Optionen

| Option | Vorteile | Nachteile |
| --- | --- | --- |
| Drei separate Rezepte | Bestehendes Modell | Keine gemeinsame Auswahl, doppelte Inhalte |
| Änderungslisten je Variante | Wenig Wiederholung | Änderungen der Basis können Varianten verfälschen |
| Optionale vollständige Varianten und Schritthilfen | Deterministischer Kochablauf, additive Speicherung | Etwas mehr Rezeptdaten |

## Empfehlung

Freitext bleibt die kleinste gemeinsame Darstellung. Portable Version 1.1 ergänzt optionale Schritthilfen anhand nullbasierter Indizes und vollständig verfasste vegetarische oder vegane Varianten. Unbekannte Zutaten müssen geprüft werden. Keine automatische Ableitung von Ernährungsmerkmalen aus Zutaten. Alte Clients dürfen nicht versehentlich Varianten löschen; bei geänderten Hauptschritten veralten nur die zugehörigen Hilfen.

Drei Oberflächen nutzen denselben Fortschritt, Timer und dieselbe gewählte Rezeptvariante. Aufklappen, Tab-Auswahl und Lernnavigation sind alternative Darstellungen. Eine revisionsgebundene Einstellung in der Datenbank gilt ausschließlich im geschützten Staging; nur wirksame Verwaltungsrollen dürfen sie ändern.

## Folgen

Additive Migration und getrennte Freigabe. Varianten sind explizite persönliche Rezeptinhalte und keine geprüften Ernährungsangaben. Keine automatische Umrechnung unbekannter Mengen und keine automatische Vorratsänderung. Produktion unverändert.

## Bestätigung

Geplant: alte und neue JSON-Verträge, unbekannte Zutaten, Schrittgrenzen, Kontotrennung, Wiederholung des Imports, alte PUTs, Katalogkopien, Rollenprüfung und parallele Layoutänderungen. Mobile Tests prüfen dieselbe Kochsession in allen Ansichten.

## Erneute Prüfung und Referenzen

Vor Produktionsfreigabe [T35](../team/teamfragen.md) entscheiden. [MVP](../mvp.md), [ADR-0027](0027-laufzeitfreigaben.md), [ADR-0011](0011-kompatibilitaet-und-schema-versionierung.md).
