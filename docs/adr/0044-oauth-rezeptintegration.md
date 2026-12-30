---
status: "vorgeschlagen"
datum: "2026-12-30"
entscheidende: []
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

Vorschlag: begrenzter Delegationsendpunkt für einen konfigurierten öffentlichen OAuth-Client mit exakter HTTPS-Callback-URI. Keycloak bleibt Anmeldeprovider. MCP ist die einzige OAuth-Ressource. Einmalcodes sind gehasht, kurzlebig, einmalig und an PKCE S256, Client, Redirect, Konto und Sitzung gebunden. Keine Refresh-Tokens, dynamische Registrierung oder URL-Abfragen. Die Integration bleibt ohne explizite Freigaben deaktiviert.

## Folgen

- Vor Aktivierung muss der Nutzer den angeforderten Zugriff bewusst bestätigen. Sitzung, Rollen und Kontofreigabe gelten weiterhin; Widerruf bleibt in der vorhandenen Oberfläche möglich.
- Nur exakt benötigte Maschinenpfade dürfen nach separatem Infrastrukturreview ohne HTTP Basic erreichbar sein. Anmelde-, Einwilligungs- und sonstige API-Pfade bleiben geschützt.
- Die Produktionskonfiguration bleibt unverändert. Staging ausschließlich mit freigegebenem Testkonto; keine Veröffentlichung.

## Bestätigung

Geplante Prüfungen: Metadata-Discovery, PKCE, Code-Wiederholung, Fremd-Callback, falsche Ressource, CSRF, Sitzungsausfall und Widerruf. Privater veganer Rezeptimport mit Zutatensuche, Vorschau, Speicherung, Schrittfolge und Kontotrennung. Live-Staging-Abnahme getrennt vom CI-Test nach [T34](../team/teamfragen.md).

## Erneute Prüfung und Referenzen

Bei mehreren Clients, Refresh-Tokens, Keycloak-Integration oder Hochverfügbarkeit neu prüfen. [MCP Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization), [OAuth-Client-Autorisierung](https://developers.openai.com/plugins/build/auth), [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636), [RFC 9207](https://www.rfc-editor.org/rfc/rfc9207).
