# Implementierung

> **Kurzfassung:** Spring Boot und Vue, ausgeliefert als ein JAR. Einrichtung, Aufbau, Datenbank, Azure. Grundlage sind [architecture.md](architecture.md) und der API-Vertrag; Stand in [kursvorgaben.md](team/kursvorgaben.md).

## Einrichtung für das Team

Einmalig installieren: Git, Java 21 LTS, den Node-Version-Manager und Docker (für Backend-Tests und Datenbank). npm kommt mit Node, Maven über den Wrapper.

### Windows / PowerShell

[nvm-windows installieren](https://github.com/nvm-windows/nvm/releases), danach das Terminal neu öffnen. Die Symlink-Umschaltung kann Administratorrechte brauchen.

Im geklonten Repository:

```powershell
$nodeVersion = (Get-Content .nvmrc -Raw).Trim()
nvm install $nodeVersion
nvm use $nodeVersion
node --version
npm.cmd --version
java -version
$env:POSTGRES_PASSWORD = '<selbst gewählt>'
docker compose --profile database up -d
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build.ps1
$env:SPRING_PROFILES_ACTIVE = 'dev'
java -jar .\backend\target\jausi-0.0.1-SNAPSHOT.jar
```

Ohne Testdaten `SPRING_PROFILES_ACTIVE` weglassen und `SPRING_DATASOURCE_URL` (`jdbc:postgresql://localhost:5432/jausi`), `_USERNAME` (`jausi`) und `_PASSWORD` setzen.

`npm.cmd` umgeht die Blockade des unsignierten `npm.ps1`; die Ausnahme für `build.ps1` gilt nur für diesen Prozess.

### macOS / Linux

[nvm-sh installieren](https://github.com/nvm-sh/nvm#installing-and-updating), dann ein neues Terminal öffnen.

```bash
# Im Repository-Verzeichnis:
nvm install
nvm use
node --version
npm --version
java -version
export POSTGRES_PASSWORD='<selbst gewählt>'
docker compose --profile database up -d
bash scripts/build.sh
export SPRING_PROFILES_ACTIVE=dev
java -jar backend/target/jausi-0.0.1-SNAPSHOT.jar
```

Ohne Testdaten gilt dasselbe wie unter Windows.

### Build und laufende Entwicklung

Nach dem Start [localhost:8080](http://localhost:8080) öffnen; `/actuator/health` meldet `UP`. `Ctrl+C` beendet den Server, `docker compose --profile database down` die Datenbank (`-v` löscht auch ihre Daten). Der Gesamtbuild prüft das Frontend, testet das Backend (Docker nötig) und verpackt Vue ins JAR.

Für schnelle Frontend-Arbeit zwei Terminals nutzen:

- Backend: `cd backend`, dann Windows `./mvnw.cmd spring-boot:run`, macOS/Linux `bash mvnw spring-boot:run`.
- Frontend: im Repo `nvm use` (Windows mit Version wie oben), dann `cd frontend`, `npm ci` und `npm run dev` (Windows `npm.cmd`). Vite leitet API-Anfragen an Port 8080 weiter.

| Problem | Lösung |
| --- | --- |
| Falsche Node-Version | `nvm list`, `nvm use`, unter Windows `where.exe node`/`where.exe npm`; Terminal neu öffnen |
| Java-Fehler | `JAVA_HOME` auf ein JDK setzen |
| Windows: Start bricht mit „Unable to establish loopback connection“ ab | Ordner `C:\tmp\jdk-uds` anlegen und `$env:JAVA_TOOL_OPTIONS = '-Djdk.net.unixdomain.tmpdir=C:\tmp\jdk-uds'` setzen |
| Datenbank lehnt das Passwort ab | Das Volume behält das erste Passwort; `docker compose --profile database down -v`, dann neu starten |
| Port 8080 belegt | alten Server beenden oder `--server.port=8081` an den JAR-Start hängen (dann auch den Vite-Proxy anpassen) |

CI nutzt `.nvmrc` (`.node-version` hat denselben Wert) und JDK 21.

### Frontend mit Mock-Server

Ohne Backend: in `frontend/` `npm run dev:mock` starten (Windows `npm.cmd`). Prism liefert Testdaten aus `api/openapi.yaml` auf Port 4010, Vite leitet `/api` dorthin. `Ctrl+C` beendet beide.

Texte der Oberfläche stehen in `frontend/src/i18n/locales/`, Deutsch in `de.json`. Ein Test prüft, dass jeder verwendete Schlüssel und Fehlercode eine deutsche Übersetzung hat.

## Struktur und Abhängigkeiten

| Teil | Inhalt |
| --- | --- |
| `frontend/` | Vue 3.5.46, TypeScript 5.9.3, Vite, vue-router, vue-i18n; Typen aus dem API-Vertrag mit openapi-typescript, Mock mit Prism. TypeScript 7 war mit vue-tsc nicht kompatibel. |
| `backend/` | Java-21-Ziel, Spring Boot 4.2.0, Starter: MVC, Security (Sitzung, CSRF), Actuator (nur Health), Validation; Data JPA, Flyway, Session JDBC mit PostgreSQL; Testcontainers. |
| Prüfwerkzeuge | Prettier, ESLint, Spotless, Vitest, JUnit mit JaCoCo, Playwright mit axe-core ([testing.md](testing.md)). |
| `compose.yml` | PostgreSQL-Container für die Entwicklung (`dev`). |

CSRF nach SPA-Muster von Spring Security; das Konto liefert `CurrentAccount`.

## Datenbank

- Das JAR braucht PostgreSQL. Der Modus `dev` (`application-dev.yml`) verbindet mit der Compose-Datenbank, sonst gilt `SPRING_DATASOURCE_*`.
- `TestDataLoader` lädt `data/test/` nur mit `dev`, einmalig beim Start; das Testkonto ist gesperrt. Der Pfad wird im Repository-Stamm und in `backend/` gefunden.
- Flyway legt Schema und Zutatenkatalog an; `scripts/generate-ingredient-catalog.py` erzeugt die Katalog-Migrationen aus `data/seed/ingredients.csv`.
- Backend-Tests starten PostgreSQL per Testcontainers und brauchen ein laufendes Docker.
- Quelle der Sitzungstabellen in `V1__schema.sql` (Migration wegen Prüfsumme unverändert): [Spring Session](https://github.com/spring-projects/spring-session/blob/main/spring-session-jdbc/src/main/resources/org/springframework/session/jdbc/schema-postgresql.sql).

## Funktionen über den MVP-Umfang hinaus

Der Umfang aus [requirements.md](requirements.md) und [mvp.md](mvp.md) bleibt unverändert. Vier Funktionen sind trotzdem umgesetzt und gelten als Erweiterung des Umfangs.

| Funktion | Wo | Abweichung |
| --- | --- | --- |
| Avatar am Konto (neun Figuren) | `PUT /api/account/avatar`, [Datenmodell](datenmodell.md#entitäten) | Widerspricht „ohne Name, Bild oder Einstellungen“ in [requirements.md](requirements.md#fachliche-regeln). |
| Synonyme für Zutaten (Suche, z. B. „Paradeiser“) | `ingredient_synonym`, `matchedSynonym` im [API-Vertrag](../api/openapi.yaml) | Ergänzt US-13; nicht in den Anforderungen. |
| Portionen und Zubereitungszeit am Rezept | Felder `servings`, `preparationMinutes` | Nicht in den Anforderungen. |
| Rückgängig nach dem Entfernen aus dem Vorrat | Web-App | Nicht in den Anforderungen. |

## Azure und Releases

- **Infrastruktur** in Germany West Central: `infra/app/bootstrap.bicep` legt die Ressourcengruppe an. `main.bicep` beschreibt einen gemeinsamen F1-Plan (kostenlos, Standard) oder B1-Plan (optional), Staging- und Produktions-App und je eine OIDC-Identität.
- **Kosten:** Preisabfrage am 23.11.2026: 0,01802 USD/Stunde für den gemeinsamen Plan, etwa 13,15 USD bei 730 Stunden, ohne weitere Dienste. Keine kostenpflichtige Datenbank. Budget und Wahl: T6/T7 in [teamfragen.md](team/teamfragen.md).

```powershell
az deployment sub what-if --location germanywestcentral --template-file infra/app/bootstrap.bicep
az deployment sub create --location germanywestcentral --template-file infra/app/bootstrap.bicep
```

**Ablauf:** Den ersten Build einmalig manuell als JAR auf die Azure-Dummy-App laden. Danach prüft `App CI` Pull Requests und baut Artefakte. `Azure app release` verteilt nur erfolgreiche Push-Builds von `main`: dasselbe JAR nach Staging, Health-Prüfung, geschützte Freigabe, Produktion. Eine Release-Sperre verhindert Überlappungen; kein Slot-Tausch.

**Vor Aktivierung:**

1. GitHub-Umgebungen `staging` und `production` auf `main` beschränken und Produktionsreviewer setzen.
2. Die Variablen `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_RESOURCE_GROUP`, `AZURE_APP_NAME` und `APP_URL` aus den Bicep-Ausgaben setzen. Secrets braucht OIDC nicht.
3. Erst dann die Repository-Variable `APP_RELEASE_ENABLED=true` setzen.

Schritte 1 und 2 erledigt nach dem Hosting-Deployment `scripts/configure-release.ps1 -DeploymentName <Name-des-Ressourcengruppen-Deployments> -ReviewerIds <numerische-GitHub-ID>` (braucht Repository-Adminrechte).

**Vor Veröffentlichung:** Rechtstexte (deutsch, englisch) zwingend von Rechtsexpertin oder -experten freigeben lassen.

**Rollback:** ein geprüftes JAR aus den CI-Artefakten erneut deployen; Nutzerdaten bleiben unverändert. `jausi.at` bleibt bis zu einem DNS-/TLS-Plan bei GitHub Pages.

**Stand in Azure:** B1 in Germany West Central hat Quote 0; auch F1 hat in allen fünf erlaubten Regionen keine Quote. Es existieren nur `rg-jausi-app` und zwei Managed Identities. Nächster Schritt: Quotenerhöhung oder anderes Abonnement (T7). F1 kann keine eigene Domain und schläft ein.
