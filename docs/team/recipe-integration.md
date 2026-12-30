# Externe Rezeptintegration

[ADR-0041](../adr/0041-externe-rezeptintegration.md), [ADR-0044](../adr/0044-oauth-rezeptintegration.md) und [OpenAPI](../../api/openapi.yaml) beschreiben den optionalen Produktpfad. Die [JSON-Vorlage](../../frontend/public/schemas/recipe/v1.json) bleibt unter `/schemas/recipe/v1.json` verfügbar. UUID-Anfrageschlüssel verhindern doppelte Importe.

Die optionale [JSON-Version 1.1](../../frontend/public/schemas/recipe/v1.1.json) erhält alle alten Pflichtfelder. Ergänzt werden Schritthilfen und vollständig verfasste Varianten; alle Zutaten benötigen eine eindeutige Zuordnung. Siehe [ADR-0045](../adr/0045-adaptives-kochen.md).

| Einstellung (Präfix `JAUSI_RECIPE_INTEGRATION_`) | Standard |
| --- | --- |
| `EXTERNAL_ENABLED`, `ALLOW_ALL_USERS`, `CATALOG_ENABLED` | false |
| `ALLOWED_ACCOUNTS`, `EDITOR_ACCOUNTS` | leer |
| `OAUTH_ENABLED`, `OAUTH_REFRESH_ENABLED` | false |
| `OAUTH_ISSUER`, `OAUTH_CLIENT_ID`, `OAUTH_REDIRECT_URI` | leer |

Auch `JAUSI_RECIPE_IMPORT_ENABLED` bleibt standardmäßig false. Kontofreigaben verwenden interne numerische IDs, keine Rollen.

## Nutzung

1. Im Rezeptarchiv „Rezeptimport & Integrationen“ öffnen.
2. Eigenes oder freigegebenes Rezept als JSON einfügen, Zutaten prüfen, bewusst übernehmen. Alternativ einen registrierten MCP-Client verbinden.
3. Über OAuth anmelden und explizit zustimmen. Persönliche Verbindungen können in der Integrationsansicht widerrufen werden.
4. MCP sucht Zutaten, erstellt eine Vorschau und importiert erst nach Bestätigung. Erfolgreicher Import liefert eine Kochansicht-URL. Unbekannte Zutaten bleiben prüfpflichtig.

MCP und REST teilen Importlogik. Manuelle Tokens bleiben kompatibel, dürfen nie in Prompts, Git oder Logs stehen und sind sitzungsgebunden. Keine externen Zugriffe auf Vorrat, Einkauf, Operations, fremde Konten oder Publikation. Redaktionelle Entwürfe erfordern separate Kontofreigabe, privilegierte Rolle und laufende Sitzung. Veröffentlichung bleibt redaktionell. Keine Allergen-Garantie.

## OAuth

Öffentlicher Client, kein Secret, exakte HTTPS-Callback-URI, PKCE S256. Keine dynamische Registrierung. Der Client übergibt die exakte Resource `ISSUER/api/v1/external/mcp` bei Autorisierung und Token-Austausch; er prüft `state` und `iss`. Discovery: `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource/api/v1/external/mcp`.

Access-Tokens gelten 15 Minuten. Mit explizitem `offline_access` und eigenem Schalter kann der persönliche Zugriff die Browser-Abmeldung überleben. Refresh-Tokens rotieren; Wiederverwendung widerruft die Familie. Höchstdauer 30 Tage, maximal sieben Tage ohne Erneuerung. Zugriff endet auch bei entzogener Kontofreigabe, gesperrtem Konto, geänderter Identitätsbindung oder Widerruf. Redaktionelle Rechte sind mit Offline-Zugriff unvereinbar.

## Bereitstellung

T34 wurde am 30.12.2026 laut Manuel vom Team freigegeben. Normales App-Deployment ändert weder Caddy noch die private `app.env`.

1. Erst Staging: Import, externe Integration, OAuth und Refresh aktivieren. Nur isolierte Testkonto-ID erlauben; `ALLOW_ALL_USERS=false`, `CATALOG_ENABLED=false`. Issuer `https://app-staging.jausi.at`. Client-ID `jausi-chatgpt`; die registrierte, exakte Callback-URI verwenden. Keine Callback-URI erraten.
2. Root-Operator sichert `/opt/jausi-netcup/staging.caddy`, prüft die [Caddy-Vorlage](../../infra/netcup/staging-oauth.caddy) und ersetzt nur den App-Staging-Block. Nur drei Discovery-GETs, POST `/oauth/token` und `/oauth/revoke`, GET/POST `/api/v1/external/mcp` ohne Basic. Maschinenpfade ohne Cookies, Bearer bleibt am MCP erhalten. Browser und Swagger bleiben geschützt.
3. Caddy validieren, App unter Release-Sperren neu starten. Health beider Apps, Nichtfreigaben, Discovery und Auth prüfen. Staging-Testkonto verbindet sich, importiert 400 g Champignons und 160 g Sojageschnetzeltes samt Schrittfolge, öffnet Kochansicht und widerruft Verbindung. Keine Testdaten im Zielkonto; Ergebnisse ohne Tokens dokumentieren.
4. Erst nach Staging-Abnahme Production separat promoten und aktivieren. Private Production-Konfiguration mit Issuer `https://app.jausi.at`, registrierter Callback-URI und geprüfter Kontofreigabe. Katalog separat mit expliziten Editor-IDs aktivieren. Bei Abweichung Schalter deaktivieren, gesicherten Proxy wiederherstellen und Health prüfen.

## ChatGPT

Die Paketentwürfe unter `integrations/chatgpt/` nutzen persönliche Rezeptrechte. Vor Einreichung Domain verifizieren, tatsächlichen OAuth-Client und Callback registrieren, Datenschutz und Nutzungsbedingungen prüfen, Icon, Testkonto, positive und negative Tests sowie Demo bereitstellen. Die Veröffentlichung verlangt eine separate Plattformprüfung; ein deployter MCP-Endpunkt ist keine freigeschaltete ChatGPT-App.

[Plugin-Dokumentation](https://developers.openai.com/plugins/build/plugins), [Einreichung](https://developers.openai.com/plugins/deploy/submission), [MCP-Transport](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http).
