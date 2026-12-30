---
status: "angenommen"
datum: "2026-12-30"
entscheidende: ["Manuel"]
einbezogen: []
informiert: []
---

# ADR-0044: OAuth-Delegation für externe Rezeptwerkzeuge

## Kontext und Fragestellung

[ADR-0041](0041-externe-rezeptintegration.md) erlaubt kurzlebige, manuell ausgestellte, kontogebundene Rezept-Tokens. Externe MCP-Clients benötigen zusätzlich standardisierte OAuth-Delegation. Dies erweitert den Vorschlag außerhalb des Kurs-MVP; keine automatische AI-Anfrage oder Veröffentlichung.

## Entscheidungskriterien

- Bestehende Anmeldung, Sitzung, Kontofreigaben und Rollenprüfung unverändert nutzen.
- Standardisierte Code-Delegation mit expliziter Einwilligung, PKCE und exaktem Ressourcenziel.
- Staging und Produktion trennen; bisherige HTTP-Basic-Grenzen nicht generell öffnen.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Keycloak als externer Autorisierungsserver | Etablierter Provider | Neue Client-Konfiguration und Zuordnung zu lokaler Sitzung erforderlich |
| Begrenzte Delegation bestehender Jausi-Grants | Bestehende Sitzung, Rollen, Widerruf, keine zusätzlichen Dienste | Sorgfältige OAuth-Protokollprüfung erforderlich |
| Manuelle Grants | Schon implementiert | Kein standardisierter Verbindungsaufbau |

## Entscheidung und Begründung

Begrenzte Delegation für einen konfigurierten öffentlichen OAuth-Client mit exakter HTTPS-Callback-URI. Keycloak bleibt Anmeldeprovider. MCP ist die einzige OAuth-Ressource. Einmalcodes sind gehasht, kurzlebig, einmalig und an PKCE S256, Client, Redirect, Konto und Sitzung gebunden. Keine dynamische Registrierung oder URL-Abfragen. Ein optionaler separater Schalter ermöglicht mit explizitem `offline_access` dauerhafte persönliche Verbindungen. Die Integration bleibt standardmäßig deaktiviert.

## Folgen

- Persönliche Offline-Grants nutzen einen 30-Tage-Höchstzeitraum, sieben Tage Inaktivität und rotierende Refresh-Tokens. Access-Tokens gelten weiter 15 Minuten. Hashes und verbrauchte Refresh-Tokens werden transaktional über Spring-Data-JPA-Repositories im Account-Modul gehalten; Wiederverwendung widerruft die gesamte Familie. Die bestehende kontobezogene Schreibsperre serialisiert konkurrierende Rotationen; vor der Sperre wird nur eine skalare Zuordnung gelesen, kein zwischengespeichertes Token-Objekt.
- Der ausdrückliche Offline-Zugriff überlebt die Browser-Abmeldung. Kontolöschung, geänderte Identitätsbindung, gesperrtes Konto, ausstehende restriktive Verwaltungsaktionen und entzogene Freigaben sperren den Zugriff. Bei verknüpften Konten wird der IdP-Status live geprüft.
- Redaktionelle Scopes bleiben ausschließlich an die bestehende privilegierte Sitzung gebunden. Nutzer können persönliche Verbindungen und manuelle Grants widerrufen.
- Nur exakt benötigte Maschinenpfade dürfen nach separatem Infrastrukturreview ohne HTTP Basic erreichbar sein. Anmelde-, Einwilligungs- und sonstige API-Pfade bleiben geschützt.
- Erst Staging mit freigegebenem Testkonto, dann getrennte Production-Promotion und kontrollierte Aktivierung. Redaktionsentwürfe ersetzen keine Veröffentlichung.

## Bestätigung

Geplante Prüfungen: Metadata-Discovery, PKCE, Code-Wiederholung, Fremd-Callback, falsche Ressource, CSRF, Sitzungsausfall, Widerruf, Rotation, Replay, Client-/Ressourcenbindung und Kontosperren. Privater veganer Rezeptimport mit Zutatensuche, Vorschau, Speicherung, Schrittfolge und Kontotrennung. Live-Staging-Abnahme getrennt vom CI-Test nach [T34](../team/teamfragen.md).

## Erneute Prüfung und Referenzen

Bei mehreren Clients, längerer Laufzeit, Keycloak-Autorisierungsserver oder Hochverfügbarkeit neu prüfen. [MCP Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization), [OAuth-Client-Autorisierung](https://developers.openai.com/plugins/build/auth), [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636), [RFC 9207](https://www.rfc-editor.org/rfc/rfc9207).
