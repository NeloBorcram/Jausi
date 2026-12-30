# Externe Rezeptintegration

[ADR-0041](../adr/0041-externe-rezeptintegration.md) und [OpenAPI](../../api/openapi.yaml) beschreiben den deaktivierten Produktpfad. Das [JSON-Schema](../../frontend/public/schemas/recipe/v1.json) wird auch unter `/schemas/recipe/v1.json` angeboten. Nutzer prüfen die Vorschau, korrigieren unklare Zutaten und bestätigen den privaten Import. Ein UUID-Anfrageschlüssel verhindert doppelte Übernahmen.

Aktivierung nur nach Freigabe, ohne Codeänderung. Variablen gelten für die App-Instanz; keine Werte sind automatisch aktiviert:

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

Kontofreigaben sind kommaseparierte interne numerische IDs, keine Rollen. Externe Zugriffe erfordern einen vom Benutzer ausgestellten Bearer-Token (15 Minuten oder Sitzungsende). Der Token wird nur einmal ausgegeben. Verbundene Identitäten erfordern strikte Sitzungsprüfung. Ein fremdes Werkzeug nutzt nur `/api/v1/external/**`; die Browserpfade verwenden weiterhin Cookies und CSRF.

MCP: `POST /api/v1/external/mcp` mit `Authorization: Bearer …` und JSON-RPC. Unterstützt sind ausgewählte Rezeptwerkzeuge und JSON-Antworten, keine Streaming-Abonnements. Manuelle Tokens bleiben kompatibel. OAuth-Delegation für einen fest registrierten öffentlichen Client ist ein eigener, deaktivierter Vorschlag ([ADR-0044](../adr/0044-oauth-rezeptintegration.md)). Protokollreferenzen: [2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http).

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

MCP und REST nutzen dieselbe Importlogik. Zugriff auf Vorrat, Einkauf, Operations, fremde Konten und Publikation ist bewusst nicht über externe Tokens freigegeben. Automatische AI-Anfragen aus Jausi sind nicht Teil dieses Entwurfs.

## OAuth (Vorschlag für Staging)

Vor Aktivierung T34 und die Proxy-Freigabe dokumentieren. OAuth nutzt dieselbe laufende, gegebenenfalls strikt geprüfte Jausi-Anmeldesitzung. Der Client muss die Einwilligung einholen. Die Oberfläche zeigt Client-ID und Scopes; Ablehnung erzeugt keinen Grant. Der Benutzer kann ausgestellte Tokens an derselben Stelle wie manuelle Grants widerrufen.

- Client verwaltet: öffentliche Client-ID, kein Secret, exakte HTTPS-Redirect-URI und S256. Im OAuth-Client die feste Registrierung hinterlegen. Keine dynamische Registrierung, Refresh-Tokens oder fremde Client-Metadaten-URLs.
- HTTPS-Issuer (ohne abschließenden Schrägstrich) und Resource `ISSUER/api/v1/external/mcp` stimmen exakt überein. Discovery unter `/.well-known/oauth-authorization-server` und `/.well-known/oauth-protected-resource/api/v1/external/mcp`.
- Der Client muss `resource` sowohl für Autorisierung als auch Token-Austausch übergeben. Er prüft `state` und `iss` am Callback. PKCE und einmalige Codes gelten maximal zwei Minuten; Einwilligungs-Anfragen maximal zehn Minuten.
- OAuth-Tokens sind nur für MCP gültig und enden nach 15 Minuten, Logout, Sitzungsinvalidierung oder Widerruf. Keine dauerhafte Sitzung. Neustart verwirft offene Autorisierungsabläufe.

### Staging-Installation nach Freigabe

Das normale App-Deployment ändert weder Caddy noch die private `app.env`. Das unveränderte Staging-Caddy-Template verlangt HTTP Basic und entfernt Authorization. OAuth-Maschinenpfade sind deshalb derzeit nicht von externen Clients erreichbar.

1. Owner prüft die freigegebene Revision und den isolierten Testaccount. In `/opt/jausi-staging/app.env` Import, externe Integration und OAuth einschalten. Nur die interne Test-Konto-ID in `ALLOWED_ACCOUNTS` aufnehmen. `ALLOW_ALL_USERS=false` und `CATALOG_ENABLED=false` belassen. Konfigurierten Client, genaue Callback-URI und `https://app-staging.jausi.at` als Issuer verwenden. Produktion nicht ändern.
2. Review der exakt begrenzten Caddy-Routen: nur GET Discovery (drei genaue Pfade), POST `/oauth/token`, GET/POST `/api/v1/external/mcp` sollen Bearer ohne HTTP Basic empfangen. Authorization nicht entfernen. Alle anderen Routen inklusive `/oauth/authorize`, Einwilligungs-API und Swagger bleiben unter bisherigem Basic-Schutz. Keine Wildcards.
3. Root-Operator sichert und validiert die private Caddy-Konfiguration; Änderung und App-Neustart unter Release-Sperren. Positive und negative Proxy-Proben, Health beider Apps und geschützte Staging-Abnahme. Bei Abweichung gesicherte Konfiguration wiederherstellen und OAuth-Schalter deaktivieren.
4. Mit separatem Staging-Testkonto per registriertem MCP-Client anmelden, erlaubte Scopes bestätigen, Zutaten prüfen, Rezeptvorschau und persönlichen Import ausführen. Zutatenkatalog benötigt einen geprüften Eintrag für Sojageschnetzeltes; keine unbemerkte Ersatz-Zutat. Testdaten bereinigen. Ergebnisse und genaue Revision ohne Tokens, Kontodaten oder Rückmeldungs-URLs dokumentieren.

Bei noch fehlender Infrastruktur- oder Teamfreigabe bleibt diese Anleitung ein Vorschlag. CI-Import mit isolierten Testdaten ist keine Live-Abnahme.

