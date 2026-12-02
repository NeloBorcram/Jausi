# MVP-Scope

## Ziel

Ein Nutzer erfasst vorhandene Zutaten und eigene Rezepte. Jausi zeigt, welche Rezepte zu den vorhandenen Zutaten passen und welche Zutaten fehlen. Der Umfang soll für ein vierköpfiges Team innerhalb des Semesterprojekts realistisch bleiben.

## ✅ Im MVP enthalten

- Konto: mit E-Mail-Adresse und Passwort anlegen, an- und abmelden und löschen; die Daten sind auf jedem Gerät verfügbar.
- Datenschutzerklärung und Impressum (im MVP als Platzhalter), ohne Anmeldung erreichbar.
- Zutatenkatalog: fest vorgegeben, vom Team von Hand gepflegt und für alle Konten gleich; passende Zutaten werden beim Tippen vorgeschlagen.
- Vorrat: Zutaten aus dem Katalog hinzufügen und entfernen.
- Rezeptarchiv: Rezepte anlegen, anzeigen, bearbeiten und nach Bestätigung löschen.
- Matching mit dem Vorrat: Anzahl fehlender Zutaten je Rezept im Archiv, Filter für vollständig passende Rezepte, fehlende Zutaten in den Rezeptdetails.
- Dauerhafte Speicherung je Konto auf dem Server.
- Eingabevalidierung und verständliche Hinweise bei leerem Vorrat oder Archiv und ohne Internetverbindung.
- Ohne Verbindung: Vorrat, Archiv mit Matching und Rezeptdetails mit dem Stand der letzten Verbindung lesen; Änderungen nur online.
- Bedienung im Browser des Smartphones, auf Android und iPhone.

Der MVP umfasst aus [requirements.md](requirements.md) die User Stories US-01 bis US-06, US-08, US-09, US-13, US-19, US-23, US-24, US-26, US-30 und US-31, die funktionalen Anforderungen FR-01 bis FR-03, FR-05, FR-06, FR-16, FR-21 und FR-22 sowie die nichtfunktionalen Anforderungen NFR-01, NFR-03 bis NFR-06 und NFR-09. Begriffe wie Zutatenkatalog und Matching sind dort im Abschnitt „Begriffe“ definiert. Das Team hat die Spezifikation am 13.11.2026 geprüft und bestätigt. Dieser Umfang enthält zwei spätere Scope-Änderungen: Konten und Server ([ADR-0002](adr/0002-architekturstil-client-server.md), seit 15.11.2026) sowie Offline-Lesen mit Matching in der Web-App ([ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md), seit 02.12.2026).

## ❌ Außerhalb des MVP

- **Mengen:** Mengenvergleich, Umrechnung von Einheiten, automatische Verbrauchsbuchung.
- **Eigene Zutaten verwalten:** anlegen mit Duplikatprüfung (US-17, US-18, Should), umbenennen (US-14, Should), unbenutzte löschen (US-15, Could). Zutaten außerhalb des Katalogs können im MVP nur in der Zubereitung stehen.
- **Konten:** Passwort zurücksetzen (US-25, Should); Sperre nach fehlgeschlagenen Anmeldungen nur, wenn Zeit bleibt.
- **Bedienkomfort:** Abfrage beim Verlassen ungespeicherter Rezepte (US-32, Should); Notiz zu Zutaten im Vorrat (US-33, Should).
- **Automatik:** AI-Rezeptgenerierung, Rezeptimporte, Barcode- oder Bilderkennung, Erkennung von Plural- und Schreibvarianten.
- **Weitere Themen:** Ablaufdaten, Benachrichtigungen, Ernährungs- und Allergiefilter.
- **Weitere Should/Could-Stories (nach dem MVP):** Suche (US-07), Filter „höchstens zwei fehlende Zutaten“ (US-10), Favoriten (US-11), Einkaufsliste (US-12) und Abhaken beim Einkaufen (US-20), Kategorien für Zutaten und Rezepte (US-21, US-22), Abschnitte in der Zubereitung (US-16).
- **Später (nach dem Kurs):** siehe Abschnitt „Für später vorgemerkt“.
- **Should-NFRs:** Leistungsziele NFR-02, NFR-07, NFR-08 und Lesbarkeit NFR-10 werden gemessen und dokumentiert, wenn im Kurs Zeit bleibt; sie sind keine Abnahmebedingung.

## 🗂️ Für später vorgemerkt

Legitime Funktionen für Jausi, die bewusst nicht im Rahmen des Kurses umgesetzt werden. Sie sind dokumentiert, damit sie nicht jedes Mal neu diskutiert werden; aufgenommen werden sie nur durch eine ausdrückliche Entscheidung des Teams.

| Funktion | Bezug | Warum später |
| --- | --- | --- |
| Eigene App für Android und iPhone | [architecture.md](architecture.md) | Die Web-App deckt beide Plattformen ab; eine App nutzt später dieselbe Server-API. |
| Jausi auf dem Startbildschirm installieren (Manifest, Icon) | [ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md) | Offline-Lesen funktioniert auch im Browser-Tab; die Installation schützt die lokale Kopie auf dem iPhone besser. |
| Daten exportieren | US-29 | Recht auf Datenübertragbarkeit; bis dahin erfüllt das Team Anfragen von Hand. |
| Einkaufsliste ohne Internet | US-28 | Setzt die Einkaufsliste (US-12, Could) und Offline-Fähigkeit voraus. |
| Verbrauchsstatistik | US-27 | Braucht über längere Zeit gesammelte Daten. |
| Zutatenkatalog aus einer externen Quelle | [requirements.md](requirements.md#bekannte-einschränkungen-und-risiken) | Lizenz, Umfang und deutsche Bezeichnungen müssten erst geprüft werden. |
| Ernährungsmerkmale wie vegan oder vegetarisch je Zutat, für Rezepte abgeleitet | [datenmodell.md](datenmodell.md#entitäten) | Verlangt einen feineren Katalog (Brot, Pesto oder Brühe sind je nach Produkt verschieden). Allergene wie glutenfrei oder laktosefrei nur mit großer Vorsicht, weil falsche Angaben gesundheitlich gefährlich sind. |
| Synchronisierung, gemeinsame Haushalte | – | Mehrere Personen an denselben Daten bringen Rechte und Konflikte mit sich. |

## 🎬 Geplanter vollständiger Demo-Anwendungsfall

Dieser Ablauf beschreibt die spätere Produktabnahme und deckt die Anwendungsfälle AF-6 und AF-1 bis AF-3 aus [requirements.md](requirements.md) ab. In Phase 1 wird seine Eindeutigkeit geprüft; die Software wird noch nicht umgesetzt oder getestet.

> **Voraussetzung:** Jausi läuft im Browser eines dokumentierten Smartphone-Testgeräts; ein zweites Gerät mit Browser, etwa ein Laptop, steht bereit. Es gibt noch kein Konto. Der Zutatenkatalog enthält unter anderem Reis, Tomate und Ei.

1. Auf dem Smartphone ein Konto mit E-Mail-Adresse und Passwort anlegen; Vorrat und Archiv sind leer.
2. Im Vorrat „tom“ eintippen und die vorgeschlagene Zutat Tomate wählen, ebenso Reis; beide stehen danach im Vorrat. Die Eingabe „Xyz“ zeigt den Hinweis „Zutat nicht im Katalog“.
3. Das Rezept „Tomatenreis“ mit den Zutaten Reis und Tomate speichern; beide werden beim Tippen vorgeschlagen.
4. Das Rezept „Eierreis“ speichern: „reis“ eintippen und die vorgeschlagene Zutat Reis wählen, dann Ei aus den Vorschlägen wählen. Ei steht danach im Rezept, aber nicht im Vorrat.
5. Das Archiv zeigt bei Tomatenreis „alles da“ und bei Eierreis „1 fehlt“. Der Filter für vollständig passende Rezepte zeigt nur Tomatenreis. In den Details von Eierreis wird Ei als fehlende Zutat angezeigt.
6. Tomate aus dem Vorrat entfernen: Das Archiv zeigt bei Tomatenreis jetzt „1 fehlt“, und in den Details steht Tomate als fehlende Zutat.
7. Abmelden und auf dem zweiten Gerät mit demselben Konto anmelden: Rezepte und aktualisierter Vorrat sind dort vorhanden.
8. Auf dem zweiten Gerät die Verbindung trennen: Archiv mit „1 fehlt“ und die Details von Eierreis bleiben lesbar, der Hinweis „Offline – Stand vom …“ erscheint, und eine Zutat hinzuzufügen ist gesperrt (US-30).

## ☑️ Definition of Done für Phase 1

Abgehakt sind nur Punkte, die sich anhand der Dokumente nachprüfen lassen. Die übrigen bestätigt das Team.

- [x] Ein anderer Entwickler versteht Produktziel, Problem und Zielgruppe ohne wesentliche Rückfragen.
- [x] Mindestens 8–10 User Stories liegen vor; jede Must-Story hat überprüfbare Akzeptanzkriterien.
- [x] Funktionale und mindestens drei relevante nichtfunktionale Anforderungen sind eindeutig und priorisiert.
- [x] MVP und spätere Erweiterungen sind klar getrennt; mindestens ein vollständiger demonstrierbarer Anwendungsfall ist beschrieben.
- [x] Zwei unterschiedliche AI-Anwendungen sind mit Eingaben, Ergebnissen und kritischer Bewertung dokumentiert: Anforderungsgenerierung und Prüfung auf Widersprüche, Lücken und Unklarheiten.
- [x] Die fünf gepflegten Dokumente (README, Anforderungen, MVP-Scope, AI-Einsatz, Personas) sind konsistent; das Team hat die noch offenen fachlichen Punkte geprüft und seine Entscheidungen dokumentiert.

> [!IMPORTANT]
> **Status:** Phase 1 ist abgeschlossen; das Team hat die Dokumentation am 13.11.2026 geprüft und bestätigt. Phase 2 ist seit 13.11.2026 freigegeben. Die Scope-Änderungen aus ADR-0002 und ADR-0005 sind angenommen, ebenso ADR-0003 und ADR-0004; ADR-0001 ist durch ADR-0004 ersetzt ([teamfragen.md](teamfragen.md#entschieden)).

Phase 3 wurde von Manuel am 23.11.2026 ausdrücklich für das technische Grundgerüst freigegeben. Implementierungsstand und Nachweise stehen in [implementation.md](implementation.md); die Dummy-Seite erfüllt noch keine Must-Story.

## Geplante spätere Produktabnahme

- [ ] Alle Must-Stories erfüllen ihre Akzeptanzkriterien.
- [ ] Die nichtfunktionalen Must-Anforderungen wurden geprüft; Ergebnisse und Testgerät werden dokumentiert.
- [ ] Matching-Tests decken vollständige, teilweise und fehlende Übereinstimmung sowie leeren Vorrat ab.
- [ ] Ein anderes Teammitglied hat die Umsetzung geprüft.
- [ ] Die fünf gepflegten Dokumente sind konsistent und aktuell; bekannte Einschränkungen sind dokumentiert.
- [ ] Installation, Start und Testausführung sind im README nachvollziehbar beschrieben.

## Entscheidungen der Teamprüfung

Das Team hat die offenen Punkte vom 09.11.2026 geprüft und Phase 1 am 13.11.2026 bestätigt; die Entscheidungen sind in [requirements.md](requirements.md) eingearbeitet. Danach wurden Nutzungskontext und Konten mit [ADR-0002](adr/0002-architekturstil-client-server.md) geändert und am 02.12.2026 Offline-Lesen mit [ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md) ins MVP aufgenommen (Manuels Vorschlag, T2). Zwischenstände stehen im [AI-Protokoll](ai-usage.md#protokoll) und in der Git-Historie.
