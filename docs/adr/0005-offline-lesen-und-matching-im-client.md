---
status: "angenommen"
datum: "2026-12-02"
entscheidende: ["Roger"]
einbezogen: ["Manuel"]
informiert: ["Manuela", "Alex"]
---

# ADR-0005: Offline lesen und Matching in der Web-App

## Kontext und Fragestellung

[ADR-0002](0002-architekturstil-client-server.md) macht Jausi zu einer Client-Server-Web-App. Dort liegt das Matching auf dem Server, und Offline-Nutzung folgt erst nach dem MVP. Am 23.11.2026 hat Manuel eine PWA mit begrenztem Offline-Modus vorgeschlagen: bereits geladene Rezepte und den Vorrat ohne Verbindung lesen, das Matching lokal rechnen und alle anderen Funktionen nur online anbieten ([T2](../team/teamfragen.md#entschieden)). Jausi wird in der Küche und beim Einkaufen genutzt, also oft ohne gutes Netz (AF-4, AF-5).

Die Frage ist, ob das ins MVP kommt und wo das Matching dann läuft. Diese Entscheidung betrifft nicht die Installation auf dem Startbildschirm, Änderungen ohne Verbindung oder eine Synchronisierung.

## Entscheidungskriterien

- Vorrat, Archiv und Rezeptdetails sind ohne Verbindung lesbar (US-30, FR-21, NFR-09).
- Das Matching ist unabhängig von der Oberfläche testbar (NFR-05) und online wie offline gleich.
- Nur eigene Daten liegen auf dem Gerät; nach dem Abmelden ist dort nichts mehr (NFR-06).
- Der Aufwand passt in die verbleibende Zeit; die Logik gibt es nur einmal.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Status quo: online, Matching auf dem Server | Am einfachsten; nur eine Datenhaltung | Ohne Netz nicht nutzbar, auch nicht beim Kochen |
| Offline lesen, Matching auf Server und Client | Server bleibt maßgeblich | Gleiche Logik in Java und TypeScript; zwei Testreihen, Abweichungsrisiko |
| **Offline lesen, Matching nur in der Web-App** | Eine Implementierung für online und offline; Backend wird reines Speichern mit Konten; eine API weniger | Web-App lädt alle Rezepte des Kontos; lokaler Speicher kann vom Browser gelöscht werden |

## Entscheidung und Begründung

**Offline lesen und Matching nur in der Web-App.** Damit wird US-30 ein Must. Die Web-App lädt Vorrat und alle Rezepte des Kontos (`GET /api/recipes` liefert vollständige Rezepte) und speichert sie als lokale Kopie im Browser. Ein Service Worker liefert die App-Dateien ohne Verbindung aus. Das Matching ist eine reine TypeScript-Funktion in der Web-App und rechnet online wie offline auf denselben Daten. `GET /api/matching` und `fehlendeZutaten` (heute `missingIngredientIds` nur in der Web-App) entfallen aus dem [API-Vertrag](../../api/openapi.yaml). Ohne Verbindung sind Änderungen gesperrt (US-30 AK 2).

Begründung: Die Daten für das Offline-Lesen müssen ohnehin im Browser liegen; das Matching braucht nur diese Daten. Eine zweite Implementierung auf dem Server bringt keinen fachlichen Gewinn. Je Konto sind es wenige Dutzend Rezepte, daher ist das Laden des ganzen Archivs unkritisch.

**Nicht im MVP:** Installation auf dem Startbildschirm (Manifest, Icon). Offline-Lesen funktioniert auch im Browser-Tab. Ohne Installation kann Safari auf dem iPhone die lokale Kopie nach sieben Tagen ohne Nutzung löschen. Das betrifft nur die Kopie, nicht die Daten auf dem Server. Vorgemerkt in [mvp.md](../mvp.md) unter „Für später vorgemerkt“.

## Folgen

- Anforderungen: US-30, FR-21 und der US-30-Teil von NFR-09 werden Must; die Offline-Einkaufsliste (US-28) bleibt später ([requirements.md](../requirements.md)).
- Architektur: Das Modul Matching und die lokale Kopie liegen in der Web-App; das Backend enthält Konto, Zutatenkatalog, Vorrat und Rezepte ([architecture.md](../architecture.md)). ADR-0002 gilt weiter, nur die Lage des Matchings und der Offline-Umfang ändern sich.
- API: 14 statt 15 Endpunkte ([api.md](../api.md)).
- Risiko: Auf einem geteilten Gerät liegen Daten im Browser, bis sich die Person abmeldet oder die Sitzung abläuft. Gegenmaßnahmen: Die Kopie gehört zu einer E-Mail-Adresse und ist höchstens sieben Tage alt. Gelöscht wird sie beim Abmelden, auch ohne Netz (die Server-Abmeldung folgt beim nächsten Start), bei einer neuen Anmeldung, bei abgelaufener Sitzung und beim Abmelden in einem anderen Tab.
- Restrisiko (Roger, 03.12.2026): Schließt jemand den Tab ohne Abmelden und ist das Gerät danach offline, bemerkt es den Ablauf der Sitzung nicht. Bis zur nächsten Verbindung, höchstens sieben Tage, kann dann jemand anderes an diesem Gerät die Kopie lesen. Auf geteilten Geräten deshalb abmelden.
- Phase 3: Das Matching-Modul aus [#16](https://github.com/NeloBorcram/Jausi/issues/16) entsteht im Frontend mit den Testfällen aus `data/test/matching-cases.csv`.

## Bestätigung

Geplante Nachweise, noch nicht durchgeführt:

- Vitest-Tests der Matching-Funktion für vollständige, teilweise und fehlende Übereinstimmung sowie leeren Vorrat (NFR-05).
- US-30 im Flugmodus und bei gestopptem Server auf Android und iPhone: Vorrat, Archiv mit Matching und Rezeptdetails lesbar, Änderungen gesperrt, nach dem Abmelden keine lokale Kopie mehr.

## Erneute Prüfung und Referenzen

Neu bewerten, wenn Änderungen ohne Verbindung nötig werden (Synchronisierung) oder ein Konto so viele Rezepte hat, dass das Laden spürbar wird. Bezug: [ADR-0002](0002-architekturstil-client-server.md), [ADR-0003](0003-technologie-stack.md).
