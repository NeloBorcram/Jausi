---
status: "vorgeschlagen"
datum: "2026-12-31"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0046: Persönliche API-Tokens

## Kontext und Fragestellung

Swagger nutzt die Sitzung. Externe Entwicklerwerkzeuge benötigen einen gezielt begrenzten Zugang (NFR-06, ADR-0041). Eine Base64-Darstellung von Kontodaten und Geheimnissen ist keine Verschlüsselung.

## Entscheidungskriterien

- Keine Rollenübernahme, keine fremden Konten und kein Zugriff ohne gültige Freigabe.
- Wiederverwendbare, widerrufbare Zugangsdaten mit begrenzter Laufzeit.
- Staging bleibt durch HTTP Basic geschützt.

## Erwogene Optionen

| Option | Vorteile | Nachteile |
| --- | --- | --- |
| Signierter JWT | Selbsterklärend, lokale Prüfung | Widerruf und Rollenänderungen benötigen dennoch eine Abfrage |
| Opaker Zufallstoken | Sofortiger Widerruf, keine enthaltenen Identitätsdaten | Datenbankabfrage pro Zugriff |
| Externe Rezeptintegration | Bereits vorhanden | Sitzungsgebunden, nur Rezeptimport |

## Entscheidung und Begründung

Vorschlag: separates persönliches Token für das eigene Konto. OWNER und ADMIN konfigurieren die zugelassenen Rollen; initial OWNER, ADMIN und MODERATOR, optional USER. 256 Bit Zufall, SHA-256-Hash, Name, Scopes, Ausgabe und Ablauf serverseitig. Maximal 30 Tage und zehn aktive Tokens. Nur bei Ausgabe wird das Geheimnis angezeigt. Widerruf markiert den Datensatz; Kontolöschung entfernt ihn.

Tokenzugriffe sind sitzungslos, prüfen aktuelle Kontobindung, Sperre und Rollen beim Identitätsdienst und erlauben nur die ausdrücklich registrierten Methoden und Pfade. Keine Verwaltung, Rollenvergabe, Anmeldedaten, Freigabelinks oder Tokenverwaltung per Token. Normale Objektberechtigungen bleiben bestehen. Die beim Erstellen wirksamen Rollen, aktuelle Rollen und Installationsfreigabe müssen sich überschneiden. Alle vorhandenen Scopes sind Produktrechte; privilegierte Rollen werden nicht in den Token-Sicherheitskontext übernommen. Eigene Tokens bleiben auch ohne Erstellungsfreigabe widerrufbar. Die Funktion ist in strikt validierten Hosting-Umgebungen verfügbar; Produktion erst nach Staging-Abnahme.

HTTP Basic und Bearer teilen den Authorization-Header. Der zusätzliche Header X-Jausi-PAT transportiert nur den persönlichen Token durch den geschützten Proxy; Authorization bleibt HTTP Basic. Außerhalb des Proxys kann Bearer genutzt werden.

## Folgen und Bestätigung

Prüfe Ablauf, Widerruf, Scope, Kontotrennung, Rollenverlust, gesperrte Konten, fehlende Identitätsquelle und Ablehnung von Verwaltungspfaden. Prüfe auch konfigurierbare Rollen, alte Tokens, Rollenverlust und Entzug der Installationsfreigabe. Produktion erst nach expliziter Freigabe und positiver Live-Abnahme.

## Erneute Prüfung und Referenzen

Bei zusätzlichem Scope, externer Delegation oder produktiver Freigabe erneut prüfen. [ADR-0041](0041-externe-rezeptintegration.md).
