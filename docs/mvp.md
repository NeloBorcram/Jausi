# MVP-Scope

> **Kurzfassung:** Vorrat und eigene Rezepte erfassen; Jausi zeigt passende Rezepte und fehlende Zutaten. Mengen, eigene Zutaten und AI bleiben draußen. Demo zur Abnahme.

## ✅ Im MVP enthalten

- Konto mit E-Mail und Passwort: anlegen, an- und abmelden, löschen.
- Anmeldesperre.
- Datenschutzerklärung und Impressum, ohne Anmeldung erreichbar.
- Fester Zutatenkatalog mit Tippvorschlägen, auch Synonyme („auch Hackfleisch“).
- Avatar für das Konto: eine Figur wählen, sonst die Initiale.
- Vorrat: Zutaten aus dem Katalog hinzufügen und entfernen.
- Rezepte: anlegen, anzeigen, bearbeiten, nach Bestätigung löschen.
- Matching: fehlende Zutaten je Rezept, Filter für vollständig passende Rezepte.
- Speicherung auf dem Server, Eingabevalidierung, Hinweise bei leeren Listen.
- Ohne Internet den letzten Stand lesen; Ändern nur online.
- Smartphone-Browser.

Der MVP umfasst aus [requirements.md](requirements.md) die User Stories US-01 bis US-06, US-08, US-09, US-13, US-19, US-23, US-24, US-26, US-30 und US-31. Funktional: FR-01 bis FR-03, FR-05, FR-06, FR-16, FR-21 und FR-22. Nichtfunktional: NFR-01, NFR-03 bis NFR-06 und NFR-09.

## ❌ Außerhalb des MVP

- **Mengen:** Mengenvergleich, Einheiten umrechnen, Verbrauch buchen.
- **Eigene Zutaten** anlegen, umbenennen, löschen.
- **Konten:** Passwort zurücksetzen.
- **Komfort:** Abfrage bei ungespeicherten Rezepten, Notiz im Vorrat.
- **Automatik:** AI-Rezepte, [Importe](adr/0041-externe-rezeptintegration.md), Barcode- und Bilderkennung.
- **Sonstiges:** Ablaufdaten, Benachrichtigungen, Ernährungsfilter.
- **Weitere Stories:** Suche, Favoriten, Einkaufsliste, Kategorien.
- **Should-NFRs** messen, wenn Zeit bleibt.

## 🗂️ Für später vorgemerkt

Kursentscheidung getrennt; [optionale Einkaufs-Beta](team/einkaufsplanung.md) und [adaptive Kochansicht](adr/0045-adaptives-kochen.md).

| Funktion | Bezug | Warum später |
| --- | --- | --- |
| Eigene App für Android und iPhone | architecture.md | Die Web-App deckt beide ab. |
| Daten exportieren | US-29 | Bis dahin erfüllt das Team Anfragen von Hand. |
| Einkaufsliste ohne Internet | US-28 | Braucht erst die Einkaufsliste (US-12). |
| Verbrauchsstatistik | US-27 | Braucht lange gesammelte Daten. |
| Zutatenkatalog aus externer Quelle | requirements.md | Lizenz und deutsche Bezeichnungen ungeprüft. |
| Ernährungsmerkmale wie vegan je Zutat | datenmodell.md | Braucht feineren Katalog; falsche Allergenangaben sind gefährlich. |
| Gemeinsames Offline-Matching | #318 | Online-Haushalt als [Beta](team/einkaufsplanung.md). |

## 🎬 Geplanter vollständiger Demo-Anwendungsfall

Deckt AF-1 bis AF-3 und AF-6 ab.

> **Voraussetzung:** Jausi läuft im Browser eines dokumentierten Smartphone-Testgeräts; ein zweites Gerät mit Browser, etwa ein Laptop, steht bereit. Es gibt noch kein Konto. Der Zutatenkatalog enthält unter anderem Reis, Tomate und Ei.

1. Auf dem Smartphone ein Konto mit E-Mail-Adresse und Passwort anlegen; Vorrat und Archiv sind leer.
2. Im Vorrat „tom“ eintippen und die vorgeschlagene Zutat Tomate wählen, ebenso Reis; beide stehen danach im Vorrat. Die Eingabe „Xyz“ zeigt den Hinweis „Zutat nicht im Katalog“.
3. Das Rezept „Tomatenreis“ mit den Zutaten Reis und Tomate speichern; beide werden beim Tippen vorgeschlagen.
4. Das Rezept „Eierreis“ speichern: „reis“ eintippen und die vorgeschlagene Zutat Reis wählen, dann Ei wählen. Ei steht danach im Rezept, aber nicht im Vorrat.
5. Das Archiv zeigt bei Tomatenreis „alles da“ und bei Eierreis „1 fehlt“. Der Filter für vollständig passende Rezepte zeigt nur Tomatenreis. In den Details von Eierreis wird Ei als fehlende Zutat angezeigt.
6. Tomate aus dem Vorrat entfernen: Das Archiv zeigt bei Tomatenreis jetzt „1 fehlt“, und in den Details steht Tomate als fehlende Zutat.
7. Abmelden und auf dem zweiten Gerät mit demselben Konto anmelden: Rezepte und aktualisierter Vorrat sind dort vorhanden.
8. Zweites Gerät offline: Archiv mit „1 fehlt“ und die Details von Eierreis bleiben lesbar, die Kopfzeile zeigt „Offline“, der Vorrat statt des Eingabefelds „Offline: Speichern ist gerade nicht möglich.“ (US-30).

## ☑️ Definition of Done für Phase 1

- [x] Ein anderer Entwickler versteht Ziel, Problem und Zielgruppe ohne wesentliche Rückfragen.
- [x] Mindestens 8–10 User Stories; jede Must-Story hat prüfbare Akzeptanzkriterien.
- [x] Funktionale und mindestens drei nichtfunktionale Anforderungen sind eindeutig und priorisiert.
- [x] MVP und Erweiterungen sind getrennt; ein vollständiger demonstrierbarer Anwendungsfall ist beschrieben.
- [x] Zwei AI-Anwendungen sind mit Eingaben, Ergebnissen und kritischer Bewertung dokumentiert: Anforderungen erzeugen und auf Widersprüche, Lücken, Unklarheiten prüfen.
- [x] Die fünf gepflegten Dokumente sind konsistent; das Team hat offene Punkte geprüft und entschieden.

## Geplante spätere Produktabnahme

Offen: US-31 AK 3. Gerätetest: nicht verlangt, nicht protokolliert ([testing.md](testing.md)).

- [ ] Alle Must-Stories erfüllen ihre Akzeptanzkriterien (US-31 AK 3 offen).
- [ ] Nichtfunktionale Must-Anforderungen sind geprüft; nicht durchgeführt, Handy nur informell über Tailscale ausprobiert.
- [x] Matching-Tests decken vollständige, teilweise und fehlende Übereinstimmung sowie leeren Vorrat ab (`matching.test.ts`).
- [ ] Ein anderes Teammitglied hat die Umsetzung geprüft: App angesehen, Code-Review nicht belegt.
- [x] Teambestätigung: laut Rückmeldung im Dezember 2026, nicht protokolliert.
- [ ] Die gepflegten Dokumente sind aktuell; bekannte Einschränkungen sind dokumentiert; nicht durchgeführt.
- [x] Installation, Start und Tests sind im README beschrieben.

## Entscheidungen der Teamprüfung

| Entscheidung | Quelle |
| --- | --- |
| Phase 1 am 13.11.2026 bestätigt | requirements.md |
| Nutzungskontext und Konten geändert | ADR-0002 |
| Offline-Lesen im MVP (02.12.2026, Vorschlag Manuel) | ADR-0005, T2 |
