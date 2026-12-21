# Gerätetest (Vorlage)

> Nicht verlangt und nicht protokolliert durchgeführt; die App wurde nur informell auf einem Handy über das private Netz (Tailscale) ausprobiert, Messwerte liegen nicht vor. Die Vorlage bleibt als möglicher Ausbau.

Manuelle Prüfung auf einem echten Smartphone für die Demo aus [mvp.md](../mvp.md) und die Anforderungen NFR-01, NFR-02, NFR-07 und NFR-10 aus [requirements.md](../requirements.md). Je einmal Android und iPhone. Ergebnisse stehen in der Tabelle am Ende.

## Vorbereitung

1. Jausi auf dem Rechner starten ([README](../../README.md#lokal-starten)) und die Adresse des Rechners im lokalen Netz ermitteln.
2. Smartphone und Rechner im selben WLAN; die App unter `http://<Adresse>:8080` im Browser des Telefons öffnen. Die Firewall muss Port 8080 zulassen.
3. Keine Konten vorhanden; der Zutatenkatalog enthält Reis, Tomate und Ei. Ein zweites Gerät mit Browser, etwa ein Laptop, steht bereit.
4. Für die Messung mit dem Referenzdatensatz: 200 Zutaten im Vorrat und 100 Rezepte anlegen. Sonst gelten die Demo-Daten und das Protokoll vermerkt das.
5. Gerät, Betriebssystem und Browser mit Version notieren.

## Demo am Telefon

Die Schritte 1 bis 8 stehen im Abschnitt „Geplanter vollständiger Demo-Anwendungsfall“ von [mvp.md](../mvp.md#-geplanter-vollständiger-demo-anwendungsfall). Jeder Schritt wird einzeln protokolliert.

## Prüfungen je Anforderung

| Anforderung | Vorgehen | Bestanden, wenn |
| --- | --- | --- |
| NFR-01 | Alle Seiten durchgehen: Registrierung, Anmeldung, Vorrat, Archiv, Rezept anlegen, Details, Datenschutz, Impressum. Hochformat mit 360 Pixel Breite oder schmaler | Kein horizontales Scrollen; Vorrat und Archiv sind von der Hauptnavigation mit einem Tipp erreichbar; alle Texte deutsch; Kopfzeile, untere Leiste und (abgemeldet) Datenschutz/Impressum bleiben beim Scrollen sichtbar, auch in der installierten App |
| NFR-10 | Rezeptdetails öffnen; Schriftgröße über die Entwicklerwerkzeuge oder Augenschein prüfen; Kontrast mit einem Prüfwerkzeug messen | Fließtext mindestens 16 Pixel; Kontrast mindestens 4,5:1 |
| NFR-02 | Im Vorrat eine Zutat entfernen oder hinzufügen und die Zeit bis zur neuen Anzeige im Archiv stoppen, 5 Wiederholungen, größten Wert notieren | Höchstens 1 Sekunde |
| NFR-07 | In Vorrat und Rezeptformular ein bis drei Buchstaben tippen und die Zeit bis zu den Vorschlägen stoppen, 5 Wiederholungen, größten Wert notieren | Höchstens 1 Sekunde nach jeder Eingabe |

Zeiten lassen sich am Telefon per Bildschirmaufnahme (Einzelbilder) oder über die Netzwerkansicht der Entwicklerwerkzeuge eines verbundenen Rechners ermitteln. Das Verfahren steht in der Bemerkung.

## Protokoll

Eine Zeile je Schritt oder Messung; leer lassen, bis geprüft wurde.

| Gerät | Browser | Datum | Schritt | Ergebnis | Messwert | Bemerkung |
| --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
