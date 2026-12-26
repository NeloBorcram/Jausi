# Gerätetest (Vorlage)

> Nicht durchgeführt. Bisher nur informelle Handynutzung über Tailscale, ohne Messprotokoll. Kein Nachweis der Offline-Abnahme.

Prüfung der [MVP-Demo](../mvp.md) und [Anforderungen](../requirements.md): Android (Chrome, Firefox) und iPhone (Safari), je im Browser und soweit unterstützt als installierte Web-App. Ein Laptop dient als zweites Gerät.

## Vorbereitung

1. Freigegebenen Staging-Build mit gültigem HTTPS nutzen; Build/Revision notieren. Service Worker brauchen einen sicheren Ursprung: WLAN-HTTP über die Rechner-IP genügt nicht. Keine Produktionskonten einsetzen.
2. Neues Browserprofil ohne Jausi-Daten; zwei synthetische Konten A und B, jeweils unterschiedliche Testrezepte und Vorräte. Online anmelden, Daten laden und Service Worker aktivieren lassen.
3. Gerät, Betriebssystem, Browser mit Version und Installationsart notieren. Für Leistungsmessungen 200 Vorratszutaten und 100 Rezepte; sonst Demodaten vermerken.

## Demo und Offline-Abnahme

Die acht Schritte der [MVP-Demo](../mvp.md#-geplanter-vollständiger-demo-anwendungsfall) einzeln protokollieren. Zusätzlich folgende Fälle je Gerät und Installationsart prüfen:

| Fall | Vorgehen und Sollzustand |
| --- | --- |
| Offline lesen (US-30 AK 1) | Flugmodus, auch WLAN aus; App vollständig schließen und starten. Vorrat, Archiv, Rezeptdetails und Matching bleiben mit letztem Stand und Offline-Hinweis lesbar. |
| Nur lesen (AK 2) | Hinzufügen, Abhaken, Rückgängig, Rezept erstellen/bearbeiten/löschen versuchen. Keine Änderungen oder automatische Warteschlange. |
| Wiederverbinden | Mit Laptop online in Konto A ändern, Telefon verbinden. Aktueller Stand erscheint; Offline-Hinweis verschwindet. Keine früheren Offline-Änderungen werden nachgesendet. |
| Abmelden (AK 3) | Im Flugmodus abmelden, App neu starten. A bleibt abgemeldet, alte Daten fehlen. Wiederverbinden und B anmelden. Keine A-Daten in B, auch nach erneutem Offline-Start. |
| Zweiter Tab | A in zwei Tabs öffnen; im zweiten abmelden und B anmelden. Erster Tab darf alte Daten nicht wieder anzeigen oder Änderungen für A in B ausführen. |
| Keine Kopie | Neues Browserprofil ohne vorherigen Online-Besuch: keine Offline-Daten versprechen. Bei gelöschtem Gerätespeicher erneut online laden. |

## Prüfungen je Anforderung

| Anforderung | Vorgehen und Sollzustand |
| --- | --- |
| NFR-01 | Alle öffentlichen und Konto-Seiten, Hochformat ≤ 360 px: kein horizontales Scrollen; Hauptnavigation erreichbar; deutsche Texte; Kopf-/Fußnavigation sichtbar wie vorgesehen. |
| NFR-10 | Details: Fließtext ≥ 16 px, Kontrast ≥ 4,5:1. |
| NFR-02 | Vorrat ändern, neue Archivübereinstimmung anzeigen; fünf Wiederholungen, Maximum ≤ 1 s. |
| NFR-07 | Zutatenvorschläge nach 1–3 Zeichen im Vorrat und Rezeptformular; fünf Wiederholungen, Maximum ≤ 1 s. |

Zeiten per Bildschirmaufnahme oder Entwicklerwerkzeug messen; Verfahren vermerken.

## Erster Nutzen

Fünf unerfahrene Personen ohne Anleitung mit Testkonten prüfen. Zielvorschlag: mindestens vier finden in drei Minuten ein Gericht; zehn Zutaten in höchstens 60 Sekunden. Beobachten, ob fehlende Zutaten, optionale Vorlieben und Offline-Status verstanden werden. Zeiten, Abbrüche und Rückfragen erfassen; keine Ergebnisse vorwegnehmen.

Mit Testkonten: [Verwaltung](staging-acceptance.md) und [Einkauf](einkaufsplanung.md).

## Protokoll

Eine Zeile je Fall, Gerät und Installationsart. Leer lassen, bis tatsächlich geprüft.

| Gerät / OS | Browser / Installation | Datum / Build | Fall | Ergebnis | Messwert / Beleg |
| --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |
