# Externe Rezeptintegration

[ADR-0041](../adr/0041-externe-rezeptintegration.md) und [OpenAPI](../../api/openapi.yaml) beschreiben den deaktivierten Produktpfad. [JSON-Schema](../../frontend/public/schemas/recipe/v1.json) unter `/schemas/recipe/v1.json`; UUID-Anfrageschlüssel verhindert doppelte Importe.

Aktivierung pro App-Instanz nur nach Freigabe:

| Einstellung | Standard |
| --- | --- |
| `JAUSI_RECIPE_IMPORT_ENABLED` | false |
| `JAUSI_RECIPE_INTEGRATION_EXTERNAL_ENABLED` | false |
| `JAUSI_RECIPE_INTEGRATION_ALLOW_ALL_USERS` | false |
| `JAUSI_RECIPE_INTEGRATION_ALLOWED_ACCOUNTS` | leer |
| `JAUSI_RECIPE_INTEGRATION_CATALOG_ENABLED` | false |
| `JAUSI_RECIPE_INTEGRATION_EDITOR_ACCOUNTS` | leer |
| `JAUSI_RECIPE_INTEGRATION_OAUTH_ENABLED` | false |
| `JAUSI_RECIPE_INTEGRATION_OAUTH_ISSUER` | leer |
| `JAUSI_RECIPE_INTEGRATION_OAUTH_CLIENT_ID` | leer |
| `JAUSI_RECIPE_INTEGRATION_OAUTH_REDIRECT_URI` | leer |

Kontofreigaben: kommaseparierte interne numerische IDs, keine Rollen. Externe Zugriffe über Bearer-Tokens (15 Minuten oder Sitzungsende), einmalige Ausgabe. Verbundene Identitäten erfordern strikte Sitzungsprüfung; Browserpfade weiterhin Cookies und CSRF.

MCP: `POST /api/v1/external/mcp` mit `Authorization: Bearer …` und JSON-RPC. Ausgewählte Rezeptwerkzeuge, JSON-Antworten, keine Streams. Manuelle Tokens bleiben kompatibel. OAuth ist ein deaktivierter Vorschlag ([ADR-0044](../adr/0044-oauth-rezeptintegration.md)). Protokollreferenzen: [2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http).

Redaktion: explizite Kontofreigabe und privilegierte Rolle. Entwurf, DE/EN-Prüfung, Veröffentlichung und Archivierung getrennt. Nur publizierte Inhalte kopierbar. Kein externer Zugriff veröffentlicht.

## Nutzung

1. Im Rezeptarchiv „Rezeptimport & Integrationen“ öffnen.
2. JSON-Vorlage oder Schema und eigene/freigegebene Inhalte verwenden.
3. JSON einfügen, Zutaten prüfen und bewusst ins private Archiv übernehmen.
4. Benötigte Rechte wählen; Token sicher im Client hinterlegen, nie in Prompts, Git oder Logs.
5. MCP: HTTPS-Endpunkt und Bearer-Header konfigurieren; alternativ JSON-Datei nutzen.

Beispiel für einen lokalen API-Test:

```bash
curl -H "Authorization: Bearer $JAUSI_RECIPE_TOKEN" \
  "https://app-staging.jausi.at/api/v1/external/ingredients?search=Reis"
```

Redaktionelle Entwürfe dürfen einsprachig sein. Vor Veröffentlichung prüfen; Angaben sind keine Allergen-Garantie. Statische Beispiele unverändert; publizierte Rezepte ins persönliche Archiv kopierbar.

MCP und REST teilen Importlogik. Keine externen Zugriffe auf Vorrat, Einkauf, Operations, fremde Konten oder Publikation; keine automatischen AI-Anfragen.

## OAuth (Vorschlag für Staging)

Vor Aktivierung T34 und Proxy-Freigabe dokumentieren. OAuth nutzt die laufende Jausi-Sitzung. Einwilligung zeigt Client-ID und Scopes; Ablehnung erzeugt keinen Grant. Widerruf wie manuelle Grants.

- Client verwaltet: öffentliche Client-ID, kein Secret, exakte HTTPS-Redirect-URI und S256. Im OAuth-Client die feste Registrierung hinterlegen. Keine dynamische Registrierung, Refresh-Tokens oder fremde Client-Metadaten-URLs.
- HTTPS-Issuer (ohne abschließenden Schrägstrich) und Resource `ISSUER/api/v1/external/mcp` stimmen exakt überein. Discovery unter `/.well-known/oauth-authorization-server` und `/.well-known/oauth-protected-resource/api/v1/external/mcp`.
- Der Client muss `resource` sowohl für Autorisierung als auch Token-Austausch übergeben. Er prüft `state` und `iss` am Callback. PKCE und einmalige Codes gelten maximal zwei Minuten; Einwilligungs-Anfragen maximal zehn Minuten.
- OAuth-Tokens sind nur für MCP gültig und enden nach 15 Minuten, Logout, Sitzungsinvalidierung oder Widerruf. Keine dauerhafte Sitzung. Neustart verwirft offene Autorisierungsabläufe.

### Staging-Installation nach Freigabe

Das normale App-Deployment ändert weder Caddy noch die private `app.env`. Das unveränderte Staging-Caddy-Template verlangt HTTP Basic und entfernt Authorization. OAuth-Maschinenpfade sind deshalb derzeit nicht von externen Clients erreichbar.

1. Owner prüft die freigegebene Revision und den isolierten Testaccount. In `/opt/jausi-staging/app.env` Import, externe Integration und OAuth einschalten. Nur die interne Test-Konto-ID in `ALLOWED_ACCOUNTS` aufnehmen. `ALLOW_ALL_USERS=false` und `CATALOG_ENABLED=false` belassen. Konfigurierten Client, genaue Callback-URI und `https://app-staging.jausi.at` als Issuer verwenden. Produktion nicht ändern.
2. Review der optionalen [Caddy-Vorlage](../../infra/netcup/staging-oauth.caddy): nur GET Discovery (drei genaue Pfade), POST `/oauth/token`, GET/POST `/api/v1/external/mcp` sollen Bearer ohne HTTP Basic empfangen. Authorization nicht entfernen. Alle anderen Routen inklusive `/oauth/authorize`, Einwilligungs-API und Swagger bleiben unter bisherigem Basic-Schutz. Keine Wildcards.
3. Root-Operator sichert `/opt/jausi-netcup/staging.caddy`, ersetzt ausschließlich den App-Staging-Block und erhält alle Auth-/Produktionsblöcke. Caddy validieren; Änderung und App-Neustart unter Release-Sperren. Positive und negative Proxy-Proben, Health beider Apps und geschützte Staging-Abnahme. Bei Abweichung gesicherte Konfiguration wiederherstellen und OAuth-Schalter deaktivieren.
4. Mit separatem Staging-Testkonto per registriertem MCP-Client anmelden, erlaubte Scopes bestätigen, Zutaten prüfen, Rezeptvorschau und persönlichen Import ausführen. Zutatenkatalog benötigt einen geprüften Eintrag für Sojageschnetzeltes; keine unbemerkte Ersatz-Zutat. Testdaten bereinigen. Ergebnisse und genaue Revision ohne Tokens, Kontodaten oder Rückmeldungs-URLs dokumentieren.

Bei noch fehlender Infrastruktur- oder Teamfreigabe bleibt diese Anleitung ein Vorschlag. CI-Import mit isolierten Testdaten ist keine Live-Abnahme.
