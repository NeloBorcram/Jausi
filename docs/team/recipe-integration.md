# Externe Rezeptintegration

[ADR-0041](../adr/0041-externe-rezeptintegration.md) und [OpenAPI](../../api/openapi.yaml) beschreiben den optionalen, installationsabhängig freigegebenen Produktpfad. Das [JSON-Schema](../../frontend/public/schemas/recipe/v1.json) wird auch unter `/schemas/recipe/v1.json` angeboten. Nutzer prüfen die Vorschau, korrigieren unklare Zutaten und bestätigen den privaten Import. Ein UUID-Anfrageschlüssel verhindert doppelte Übernahmen.

Die optionale [JSON-Version 1.1](../../frontend/public/schemas/recipe/v1.1.json) erhält alle alten Pflichtfelder. Ergänzt werden Schritthilfen und vollständig verfasste Varianten; alle Zutaten benötigen eine eindeutige Zuordnung. Siehe [ADR-0045](../adr/0045-adaptives-kochen.md).

Aktivierung nur nach Freigabe, ohne Codeänderung. Variablen gelten für die App-Instanz; keine Werte sind automatisch aktiviert:

| Einstellung | Standard |
| --- | --- |
| `JAUSI_RECIPE_IMPORT_ENABLED` | false |
| `JAUSI_RECIPE_INTEGRATION_EXTERNAL_ENABLED` | false |
| `JAUSI_RECIPE_INTEGRATION_ALLOW_ALL_USERS` | false |
| `JAUSI_RECIPE_INTEGRATION_ALLOWED_ACCOUNTS` | leer |
| `JAUSI_RECIPE_INTEGRATION_CATALOG_ENABLED` | false |
| `JAUSI_RECIPE_INTEGRATION_EDITOR_ACCOUNTS` | leer |

Kontofreigaben sind kommaseparierte interne numerische IDs, keine Rollen. Externe Zugriffe erfordern einen vom Benutzer ausgestellten Bearer-Token (15 Minuten oder Sitzungsende). Der Token wird nur einmal ausgegeben. Verbundene Identitäten erfordern strikte Sitzungsprüfung. Ein fremdes Werkzeug nutzt nur `/api/v1/external/**`; die Browserpfade verwenden weiterhin Cookies und CSRF.

MCP: `POST /api/v1/external/mcp` mit `Authorization: Bearer …` und JSON-RPC. Unterstützt sind ausgewählte Rezeptwerkzeuge und JSON-Antworten, keine Streaming-Abonnements oder OAuth-Registrierung. Clients müssen einen manuell bereitgestellten Token unterstützen. Protokollreferenzen: [2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http).

Redaktion: explizite Kontofreigabe plus privilegierte Rolle. Entwurf, DE/EN-Prüfung, Veröffentlichung und Archivierung sind voneinander getrennt. Nur publizierte Inhalte werden kopiert, private Kopien bleiben unabhängig. Kein externer Zugriff veröffentlicht.

## Nutzung

1. Im Rezeptarchiv „Rezeptimport & Integrationen“ öffnen.
2. JSON-Vorlage oder Schema an den externen Assistenten geben. Nur eigene oder freigegebene Inhalte importieren.
3. JSON einfügen, Zutaten prüfen und bewusst ins private Archiv übernehmen.
4. Optional nur benötigte Zugriffe auswählen und den einmalig angezeigten Token sicher im kompatiblen Client hinterlegen. Nicht in Prompts, Git oder Logs speichern.
5. Für MCP den HTTPS-Endpunkt der tatsächlich verwendeten Instanz sowie den Bearer-Header konfigurieren. Ein Client ohne manuelle Header-Unterstützung kann zunächst die JSON-Datei nutzen.

Beispiel für einen lokalen API-Test:

```bash
curl -H "Authorization: Bearer $JAUSI_RECIPE_TOKEN" \
  "https://app-staging.jausi.at/api/v1/external/ingredients?search=Reis"
```

Der Editor kann eine einzelne Sprache vorschlagen und die zweite später ergänzen. Einträge sind vor Veröffentlichung zu prüfen; Ernährungsangaben sind keine Allergen-Garantie. Die vorhandenen statischen Beispielrezepte bleiben unverändert. Publizierte redaktionelle Rezepte werden als eigene Beispiele angezeigt und können in das private Archiv kopiert werden.

Die kurzlebigen Rezept-Tokens sind von den [persönlichen API-Zugriffstokens (PAT)](swagger.md) getrennt; deren Bearer-Zugriff gilt für ausgewählte fachliche REST-Endpunkte. MCP und REST nutzen dieselbe Importlogik. Zugriff auf Vorrat, Einkauf, Operations, fremde Konten und Publikation ist bewusst nicht über externe Tokens freigegeben. OAuth-Delegation ist ein separater [offener Entwurf (#641)](https://github.com/NeloBorcram/Jausi/pull/641), nicht Teil von main. Automatische AI-Anfragen aus Jausi sind nicht vorgesehen.
