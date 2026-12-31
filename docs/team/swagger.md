# Interaktive API-Dokumentation

**Kurzfassung:** Die geschützte Entwickleransicht nutzt den bestehenden API-Vertrag.

Swagger UI unter `/swagger` verwendet dieselbe [OpenAPI-Datei](../../api/openapi.yaml), ausgeliefert unter `/swagger/openapi.yaml`. Die UI-Dateien kommen aus dem [Swagger-UI-WebJar](https://central.sonatype.com/artifact/org.webjars/swagger-ui/5.36.0), ohne CDN oder externe Validierung.

Staging aktiviert die Dokumentation anhand des konfigurierten Keycloak-Issuers. Zugriff haben nur angemeldete OWNER, ADMIN oder DEV mit aktuell wirksamer Rolle. Produktion und private Installationen sind standardmäßig deaktiviert. Loopback-Entwicklung über `docker compose up` und `node scripts/dev-local.mjs` aktiviert Swagger; eine Anmeldung bleibt nötig. Bei direktem Backend-Start kann `JAUSI_SWAGGER_ENABLED=true` gesetzt werden. `false` deaktiviert die Dokumentation auch auf Staging.

Zuerst in Jausi anmelden, dann `/swagger` auf derselben Instanz öffnen. „Try it out“ verwendet die Sitzung und den CSRF-Header; die fachlichen Berechtigungen bleiben unverändert. Unter Konto → Persönliche API-Zugriffstokens (PAT) erstellen berechtigte Nutzer eigene Tokens mit Scopes und 1–720 Stunden Gültigkeit. Eigene Tokens bleiben widerrufbar. Die Rollenfreigabe liegt unter Verwaltung → Funktionen; initial OWNER, ADMIN und MODERATOR, USER optional. Den geheimen Wert sofort kopieren. In Staging unter „Authorize“ ausschließlich `stagingPersonalAccessToken` (Header `X-Jausi-PAT`) verwenden: Der Proxy benötigt Authorization für HTTP Basic und entfernt ihn vor der Weiterleitung. Außerhalb dieses Proxys gilt `Authorization: Bearer <Token>`. Tokens werden in Swagger nicht dauerhaft gespeichert. Die bestehende externe Rezeptintegration bleibt separat.
